"""Atomic local check-ins. Capture observations without enabling clinical rules."""

import hashlib
import json
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import Field, StrictFloat, StrictInt, model_validator

from app.api import logged_event, require_capture_user, validate_observation
from app.contracts import Contract, Event
from app.ingestion.models import CandidateEvent, CaptureDate
from app.ingestion.validation import FLOW_LEVELS, event_identity
from app.storage import get_events, save_events

router = APIRouter(prefix="/api/users", tags=["Check-ins"])
Symptom = Literal[
    "cramps", "pain", "tiredness", "dizziness", "acne", "hot_flashes", "night_sweats",
    "poor_sleep", "mood_changes", "daily_activity_impact",
]


class SymptomAnswer(Contract):
    name: Symptom
    severity: int = Field(ge=1, le=5, strict=True)


class CheckinRequest(Contract):
    request_id: UUID
    event_date: CaptureDate
    cadence: Literal["daily", "weekly", "monthly"]
    module: Literal["general", "changes", "teen", "cycles"] = "general"
    answers: dict[str, StrictInt | StrictFloat] = Field(default_factory=dict, max_length=5)
    symptoms: list[SymptomAnswer] = Field(default_factory=list, max_length=10)
    flow: str | None = None
    reviewed_dates: bool = Field(default=False, strict=True)

    @model_validator(mode="after")
    def meaningful_observations(self):
        if len({item.name for item in self.symptoms}) != len(self.symptoms):
            raise ValueError("choose each symptom once")
        if self.flow is not None and self.flow not in FLOW_LEVELS:
            raise ValueError("choose a supported flow label")
        if not (self.answers or self.symptoms or self.flow is not None or self.reviewed_dates):
            raise ValueError("add an observation or confirm that you reviewed your dates")
        if self.reviewed_dates and self.cadence != "monthly":
            raise ValueError("date review belongs to a monthly check-in")
        return self


class CheckinResponse(Contract):
    request_id: UUID
    events: list[Event]
    clinical_assessment: Literal["disabled_pending_review"] = "disabled_pending_review"


@router.post("/{user_id}/checkins", status_code=201)
def save_checkin(user_id: UUID, body: CheckinRequest, request: Request) -> CheckinResponse:
    state = request.app.state
    today = state.today()
    fingerprint = hashlib.sha256(json.dumps(body.model_dump(mode="json"), sort_keys=True).encode()).hexdigest()
    with state.store.transaction(write=True) as connection:
        user = require_capture_user(connection, user_id, today)
        receipt = connection.execute(
            "SELECT * FROM checkin_receipts WHERE user_id = ? AND request_id = ?",
            (str(user_id), str(body.request_id)),
        ).fetchone()
        if receipt:
            if receipt["fingerprint"] != fingerprint:
                raise HTTPException(409, "this check-in request was already used with different answers")
            return CheckinResponse.model_validate_json(receipt["response_json"])
        candidates = [CandidateEvent(type="checkin", event_date=body.event_date, payload_json={
            "answers": body.answers, "cadence": body.cadence, "module": body.module,
            "reviewed_dates": body.reviewed_dates,
        })]
        candidates.extend(CandidateEvent(type="symptom", event_date=body.event_date,
                                        payload_json=item.model_dump()) for item in body.symptoms)
        if body.flow is not None:
            candidates.append(CandidateEvent(type="flow", event_date=body.event_date,
                                             payload_json={"level": body.flow}))
        candidates = [validate_observation(item, user, today) for item in candidates]
        existing = {event_identity(item) for item in get_events(connection, user_id)}
        if any(event_identity(item) in existing for item in candidates):
            raise HTTPException(409, "An observation of this type is already saved on that date. Review your timeline; nothing from this check-in was saved.")
        events = [logged_event(item, user, state.ingestion.weights, today) for item in candidates]
        save_events(connection, events)
        result = CheckinResponse(request_id=body.request_id, events=events)
        connection.execute("INSERT INTO checkin_receipts VALUES (?, ?, ?, ?)",
                           (str(user_id), str(body.request_id), fingerprint, result.model_dump_json()))
        return result
