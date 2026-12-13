"""Shared classification and validation for every preview and confirmation."""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from uuid import UUID, uuid4

from app.contracts import Event, QualityReport, Source, User
from app.cycles import derive_starts, interval_flags
from app.ingestion.models import CandidateEvent, Proposal
from app.ingestion.parsing import ParsedRow
from app.ingestion.validation import event_identity, validate_candidate


@dataclass
class Classified:
    report: QualityReport
    events: list[Event]
    derived_start_dates: list[date] = field(default_factory=list)


def proposals_for(rows: list[ParsedRow]) -> list[Proposal]:
    return [
        Proposal(id=index, row=row.number, event=event, alternatives=row.alternatives, hint=row.hint)
        for index, (row, event) in enumerate(
            ((row, event) for row in rows for event in row.events), start=1,
        )
    ]


def make_event(
    candidate: CandidateEvent, user_id: UUID, source: Source, weight: float,
    *, batch_id: UUID | None = None, supersedes_id: UUID | None = None,
) -> Event:
    return Event(
        **candidate.model_dump(), id=uuid4(), user_id=user_id, source=source,
        quality_weight=weight, batch_id=batch_id, supersedes_id=supersedes_id,
        recorded_at=datetime.now(UTC),
    )


def classify(
    rows: list[ParsedRow], proposals: list[Proposal], active: list[Event], user: User, as_of: date,
    source: Source, weight: float, gap_threshold: int, *, batch_id: UUID | None = None,
) -> Classified:
    by_identity = defaultdict(list)
    for event in active:
        by_identity[event_identity(event)].append(event)
    by_row = defaultdict(list)
    for proposal in proposals:
        by_row[proposal.row].append(proposal.event)
    issues_by_row = {row.number: list(row.issues) for row in rows}
    accepted_by_row = defaultdict(list)
    duplicates = rejected = 0
    for row in rows:
        issues = issues_by_row[row.number]
        repeated = False
        failed = bool(issues)
        for candidate in by_row[row.number]:
            try:
                candidate = validate_candidate(
                    candidate, user.dob, as_of, recalled=source == Source.RECALLED or bool(candidate.date_uncertainty_days),
                )
            except ValueError as error:
                code = "future_date" if candidate.event_date > as_of else "invalid_event"
                _issue(issues, row.number, code, str(error))
                failed = True
                continue
            if row.hint == "duplicate" and candidate == row.events[0]:
                repeated = True
                continue
            identity = event_identity(candidate)
            observations = by_identity[identity]
            matching_source = [prior for prior in observations if prior.source == source]
            if any(_same_observation(candidate, prior) for prior in matching_source):
                _issue(issues, row.number, "duplicate", "matching observation already exists")
                repeated = True
                continue
            if matching_source:
                _issue(issues, row.number, "conflicting_observation",
                       "same-source observation conflicts with an existing value; use a correction")
                failed = True
                continue
            if observations:
                _issue(issues, row.number, "cross_source_overlap",
                       "another source has an observation of this type and date")
                if any(not _same_observation(candidate, prior) for prior in observations):
                    _issue(issues, row.number, "cross_source_conflict",
                           "sources disagree on the value or date uncertainty")
            event = make_event(candidate, user.id, Source.RECALLED if candidate.date_uncertainty_days else source,
                               0.5 if candidate.date_uncertainty_days else weight, batch_id=batch_id)
            accepted_by_row[row.number].append(event)
            observations.append(event)
        if row.number not in accepted_by_row:
            if repeated and not failed:
                duplicates += 1
            else:
                rejected += 1
                if not issues:
                    _issue(issues, row.number, "omitted", "all proposals for the row were omitted")

    accepted = [event for events in accepted_by_row.values() for event in events]
    previous_starts = {start.date for start in derive_starts(active)}
    starts = derive_starts(active + accepted)
    boundary_rows = {event.id: row for row, events in accepted_by_row.items() for event in events}
    for start in starts:
        if len(start.sources) > 1:
            for row in sorted({boundary_rows[event_id] for event_id in start.event_ids if event_id in boundary_rows}):
                _issue(issues_by_row[row], row, "cross_source_start",
                       "same-day observations contribute to one cycle boundary")
    for first, second in zip(starts, starts[1:]):
        days = (second.date - first.date).days
        for flag in interval_flags(days, gap_threshold):
            involved = {boundary_rows[event_id] for event_id in first.event_ids + second.event_ids
                        if event_id in boundary_rows}
            for row in sorted(involved):
                _issue(issues_by_row[row], row, flag,
                       f"{days}-day interval from {first.date} to {second.date}")

    report = QualityReport(
        rows_read=len(rows),
        rows_ok=len(accepted_by_row),
        dupes_removed=duplicates,
        flagged=sum(bool(issues_by_row[row]) for row in accepted_by_row),
        rejected=rejected,
        issues=[issue for issues in issues_by_row.values() for issue in issues],
    )
    derived = [start.date for start in starts if start.from_flow and start.date not in previous_starts]
    return Classified(report, accepted, derived)


def _same_observation(candidate: CandidateEvent, prior: Event) -> bool:
    return (candidate.payload_json, candidate.date_uncertainty_days) == (
        prior.payload_json, prior.date_uncertainty_days,
    )


def _issue(issues: list[dict], row: int, code: str, message: str) -> None:
    issue = {"row": row, "code": code, "message": message}
    if issue not in issues:
        issues.append(issue)
