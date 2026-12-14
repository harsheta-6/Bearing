import re
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BeforeValidator, Field, JsonValue, StringConstraints, model_validator

from app.contracts import Contract, Cycle, Event, ImportBatch, QualityReport, Source, User, UserContext

NonBlank = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
DateOrder = Literal["auto", "day_first", "month_first"]
CsvShape = Literal["auto", "starts", "daily", "wide"]


def _capture_date(value):
    if type(value) is date or (isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)):
        return value
    raise ValueError("provide a YYYY-MM-DD date")


CaptureDate = Annotated[date, BeforeValidator(_capture_date)]


class CandidateEvent(Contract):
    type: Literal["period_start", "period_end", "flow", "symptom", "checkin", "note"]
    event_date: CaptureDate
    date_uncertainty_days: int = Field(default=0, ge=0, le=366, strict=True)
    payload_json: dict[str, JsonValue] = Field(default_factory=dict)


class RecallRequest(Contract):
    earliest_date: CaptureDate
    latest_date: CaptureDate
    notes: NonBlank | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def ordered_window(self):
        if self.latest_date < self.earliest_date:
            raise ValueError("latest_date must not precede earliest_date")
        if (self.latest_date - self.earliest_date).days > 732:
            raise ValueError("recall window must be at most 732 days")
        return self


class CsvPreviewRequest(Contract):
    regional_order: Literal["day_first", "month_first"] | None = None
    filename: NonBlank = Field(max_length=255)
    text: str | None = Field(default=None, max_length=1_000_000)
    base64_data: str | None = Field(default=None, max_length=1_400_000)
    date_order: DateOrder = "auto"
    shape: CsvShape = "auto"
    mapping: dict[str, str] | None = None
    flow_scale: Literal["0-4", "0-3"] = "0-4"
    as_of_date: CaptureDate | None = None

    @model_validator(mode="after")
    def one_input_encoding(self):
        if (self.text is None) == (self.base64_data is None):
            raise ValueError("provide exactly one of text or base64_data")
        return self


class TextRequest(Contract):
    regional_order: Literal["day_first", "month_first"] | None = None
    date_order: DateOrder = "auto"
    text: NonBlank = Field(max_length=20000)


class ConfirmationRequest(Contract):
    preview_id: UUID
    confirmed: bool = Field(strict=True)
    edits: dict[int, CandidateEvent | None] = Field(default_factory=dict)

    @model_validator(mode="after")
    def explicitly_confirmed(self):
        if not self.confirmed:
            raise ValueError("confirmed must be true")
        return self


class OnboardingRequest(Contract):
    consent: bool = Field(strict=True)
    consent_version: NonBlank = Field(max_length=40)
    nickname: NonBlank = Field(default="Me", max_length=60)
    dob: CaptureDate
    period_status: Literal["menstruating", "not_started", "stopped_12_months", "unknown"] | None = None
    last_period_start: CaptureDate | None = None
    pregnancy_status: Literal["not_pregnant", "pregnant", "breastfeeding", "postpartum", "unknown"] | None = None
    medication_context: list[Literal[
        "none", "unknown", "hormonal_contraception", "hormone_therapy",
        "copper_iud", "recent_hormonal_stop",
    ]] | None = Field(default=None, max_length=6)
    surgery_context: list[Literal["hysterectomy", "oophorectomy"]] | None = Field(
        default=None, max_length=2,
    )
    condition_context: list[Literal["pcos", "thyroid_condition"]] | None = Field(
        default=None, max_length=2,
    )

    @model_validator(mode="after")
    def consistent_medication_context(self):
        values = set(self.medication_context or [])
        if len(values) > 1 and values.intersection({"none", "unknown"}):
            raise ValueError("none and unknown are standalone medication declarations")
        return self


class Profile(Contract):
    user: User | None
    age: int
    scope_status: Literal["eligible", "out_of_scope"]
    scope_reasons: list[str]
    reliability_hints: list[str]
    contexts: list[UserContext]


class Proposal(Contract):
    alternatives: list[CandidateEvent] = Field(default_factory=list)
    hint: str = ""
    id: int
    row: int
    event: CandidateEvent


class Preview(Contract):
    id: UUID
    source: Source
    as_of_date: date
    report: QualityReport
    proposed_events: list[Proposal]
    csv_shape: Literal["starts", "daily", "wide"] | None = None
    encoding: str | None = None
    delimiter: str | None = None
    headers: list[str] = Field(default_factory=list)
    mapping: dict[str, str] = Field(default_factory=dict)
    derived_start_dates: list[date] = Field(default_factory=list)


class Confirmation(Contract):
    preview_id: UUID
    events: list[Event]
    report: QualityReport
    batch: ImportBatch | None = None


class StartBoundary(Contract):
    date: date
    anchor_event_id: UUID
    event_ids: list[UUID]
    from_flow: bool
    sources: list[Source]
    quality_weight: float
    date_uncertainty_days: int


class Timeline(Contract):
    events: list[Event]
    starts: list[StartBoundary]


class CycleView(Cycle):
    answered_unknown: bool = False
    eligible: bool
    flags: list[str]


class GapResolutionRequest(Contract):
    resolution: Literal["skipped_confirmed", "unknown"] | None = None
    missing_start_date: CaptureDate | None = None

    @model_validator(mode="after")
    def one_resolution(self):
        if (self.resolution is None) == (self.missing_start_date is None):
            raise ValueError("provide a resolution or one missing start date")
        return self
