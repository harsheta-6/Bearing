"""Process-local previews and durable, atomic confirmation receipts."""

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from sqlite3 import Connection
from threading import Lock
from time import monotonic
from uuid import UUID, uuid4

from fastapi import HTTPException

from app.contracts import ImportBatch, QualityReport, Source, User
from app.ingestion.models import (
    CandidateEvent, Confirmation, ConfirmationRequest, Preview, RecallRequest,
)
from app.ingestion.parsing import CsvInput, ParsedRow
from app.ingestion.quality import classify, proposals_for
from app.ingestion.validation import validate_candidate
from app.storage import event_revision, get_batches, get_events, save_batch, save_events

PREVIEW_TTL_SECONDS = 30 * 60
PREVIEW_LIMIT = 32


@dataclass
class PendingPreview:
    user_id: UUID
    response: Preview
    rows: list[ParsedRow]
    revision: int
    filename: str | None
    expires_at: float


class Ingestion:
    def __init__(self, quality: dict):
        self.weights = quality["quality_weights"]
        self.gap_threshold = quality["gap_review"]["threshold_days"]
        self._pending: dict[UUID, PendingPreview] = {}
        self._lock = Lock()

    def discard_previews(self, user_id: UUID) -> None:
        with self._lock:
            self._pending = {key: entry for key, entry in self._pending.items() if entry.user_id != user_id}

    def discard_confirmed(self, preview_id: UUID) -> None:
        with self._lock:
            self._pending.pop(preview_id, None)

    def preview(
        self, connection: Connection, user: User, as_of: date, source: Source,
        rows: list[ParsedRow], *, csv_input: CsvInput | None = None,
    ) -> Preview:
        proposals = proposals_for(rows)
        if len(proposals) > 15000:
            raise HTTPException(status_code=422, detail="preview accepts at most 15000 proposals")
        classified = classify(rows, proposals, get_events(connection, user.id), user, as_of, source,
                              self.weights[source], self.gap_threshold)
        response = Preview(
            id=uuid4(), source=source, as_of_date=as_of, report=classified.report,
            proposed_events=proposals, derived_start_dates=classified.derived_start_dates,
            csv_shape=csv_input.shape if csv_input else None,
            encoding=csv_input.encoding if csv_input else None,
            delimiter=csv_input.delimiter if csv_input else None,
            headers=csv_input.headers if csv_input else [],
            mapping=csv_input.mapping if csv_input else {},
        )
        filename = csv_input.filename if csv_input else None
        if source == Source.EXTRACTED_TEXT and any(row.hint for row in rows):
            filename = "Text note"
        pending = PendingPreview(
            user.id, response, rows, event_revision(connection, user.id),
            filename, monotonic() + PREVIEW_TTL_SECONDS,
        )
        with self._lock:
            now = monotonic()
            expired = [key for key, entry in self._pending.items() if entry.expires_at <= now]
            for key in expired:
                del self._pending[key]
            if len(self._pending) >= PREVIEW_LIMIT:
                del self._pending[next(iter(self._pending))]
            self._pending[response.id] = pending
        return response

    def confirm(
        self, connection: Connection, user: User, request: ConfirmationRequest, today: date,
    ) -> Confirmation:
        fingerprint = hashlib.sha256(
            json.dumps(request.model_dump(mode="json"), sort_keys=True, separators=(",", ":")).encode(),
        ).hexdigest()
        receipt = connection.execute(
            "SELECT fingerprint, response_json FROM confirmation_receipts WHERE id = ? AND user_id = ?",
            (str(request.preview_id), str(user.id)),
        ).fetchone()
        if receipt:
            if receipt["fingerprint"] != fingerprint:
                raise HTTPException(status_code=409, detail="preview already confirmed with different edits")
            return _restore_receipt(connection, user, request.preview_id, receipt["response_json"])

        with self._lock:
            pending = self._pending.get(request.preview_id)
        if pending is None or pending.user_id != user.id or pending.expires_at <= monotonic():
            raise HTTPException(status_code=404, detail="preview unavailable; create a new preview")
        if event_revision(connection, user.id) != pending.revision:
            raise HTTPException(status_code=409, detail="timeline changed; create a new preview")

        preview = pending.response
        if preview.as_of_date > today:
            raise HTTPException(status_code=409, detail="capture date changed; create a new preview")
        proposal_ids = {proposal.id for proposal in preview.proposed_events}
        if request.edits.keys() - proposal_ids:
            raise HTTPException(status_code=422, detail="edit identifies an unknown proposal")
        proposals = []
        for proposal in preview.proposed_events:
            edited = request.edits.get(proposal.id, proposal.event)
            if edited is None:
                continue
            if proposal.id in request.edits:
                try:
                    edited = validate_candidate(
                        edited, user.dob, preview.as_of_date,
                        recalled=preview.source == Source.RECALLED or bool(edited.date_uncertainty_days),
                    )
                except ValueError as error:
                    raise HTTPException(status_code=422, detail=f"proposal {proposal.id}: {error}") from None
            proposals.append(proposal.model_copy(update={"event": edited}))

        batch_id = uuid4() if pending.filename is not None and proposals else None
        classified = classify(
            pending.rows, proposals, get_events(connection, user.id), user,
            preview.as_of_date, preview.source, self.weights[preview.source],
            self.gap_threshold, batch_id=batch_id,
        )
        if not classified.events and not classified.report.dupes_removed:
            raise HTTPException(status_code=422, detail="confirmation has no new valid observations")
        batch = None
        if not classified.events:
            batch_id = None
        if batch_id is not None:
            batch = ImportBatch(
                id=batch_id, user_id=user.id, filename=pending.filename, mapping_json=preview.mapping,
                quality_report_json=classified.report, imported_at=datetime.now(UTC),
            )
            save_batch(connection, batch)
        save_events(connection, classified.events)
        saved = {
            "event_ids": [str(event.id) for event in classified.events],
            "batch_id": str(batch_id) if batch_id else None,
            "report": classified.report.model_dump(mode="json") if not batch_id else None,
        }
        connection.execute(
            "INSERT INTO confirmation_receipts (id, user_id, fingerprint, response_json) VALUES (?, ?, ?, ?)",
            (str(request.preview_id), str(user.id), fingerprint, json.dumps(saved)),
        )
        return Confirmation(
            preview_id=request.preview_id, events=classified.events, report=classified.report, batch=batch,
        )


def recall_rows(request: RecallRequest) -> list[ParsedRow]:
    elapsed = (request.latest_date - request.earliest_date).days
    center = request.earliest_date + timedelta(days=elapsed // 2)
    payload = {
        "earliest_date": request.earliest_date.isoformat(),
        "latest_date": request.latest_date.isoformat(),
    }
    if request.notes:
        payload["notes"] = request.notes
    event = CandidateEvent(
        type="period_start", event_date=center, date_uncertainty_days=(elapsed + 1) // 2,
        payload_json=payload,
    )
    return [ParsedRow(1, [event])]


def _restore_receipt(
    connection: Connection, user: User, preview_id: UUID, saved_json: str,
) -> Confirmation:
    saved = json.loads(saved_json)
    by_id = {str(event.id): event for event in get_events(connection, user.id, history=True)}
    batch = None
    if saved.get("undone"):
        raise HTTPException(409, "This save was undone.")
    if saved["batch_id"] is not None:
        batch = next(batch for batch in get_batches(connection, user.id) if str(batch.id) == saved["batch_id"])
    report = batch.quality_report_json if batch else QualityReport.model_validate(saved["report"])
    return Confirmation(preview_id=preview_id, events=[by_id[event_id] for event_id in saved["event_ids"]],
                        report=report, batch=batch)
