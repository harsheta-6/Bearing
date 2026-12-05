"""Versioned wire contracts. Persistence and clinical logic arrive in later phases."""

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, JsonValue, model_validator

CONTRACT_VERSION = "1.0.0"
Weight = Annotated[float, Field(ge=0, le=1)]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Source(StrEnum):
    LOGGED_SAME_DAY = "logged_same_day"
    LOGGED_LATE = "logged_late"
    IMPORTED = "imported"
    EXTRACTED_TEXT = "extracted_text"
    RECALLED = "recalled"


Stage = Literal["adolescent", "reproductive", "perimenopause"]
Level = Literal["seek_care_now", "see_doctor_soon", "mention_at_checkup", "none"]


class User(Contract):
    id: UUID
    nickname: str = Field(min_length=1, max_length=60)
    dob: date
    adolescent_mode: bool
    consent_version: str
    consent_at: datetime


class UserContext(Contract):
    id: UUID
    user_id: UUID
    kind: Literal[
        "contraception", "hormone_therapy", "condition", "family_history",
        "medication", "supplement", "diet", "activity_level", "pregnancy_status",
        "period_status", "surgical_history", "menarche_age", "usual_cycle_length",
        "goals", "lifestyle",
    ]
    value_json: JsonValue
    valid_from: date
    valid_to: date | None = None
    source: Literal["onboarding", "profile_update", "checkin", "imported"]

    @model_validator(mode="after")
    def ordered_dates(self):
        if self.valid_to is not None and self.valid_to < self.valid_from:
            raise ValueError("valid_to must not precede valid_from")
        return self


class Event(Contract):
    id: UUID
    user_id: UUID
    type: Literal["period_start", "period_end", "flow", "symptom", "checkin", "note"]
    event_date: date
    date_uncertainty_days: int = Field(default=0, ge=0)
    payload_json: dict[str, JsonValue] = Field(default_factory=dict)
    source: Source
    quality_weight: Weight
    batch_id: UUID | None = None
    supersedes_id: UUID | None = None
    recorded_at: datetime


class QualityReport(Contract):
    rows_read: int = Field(ge=0)
    rows_ok: int = Field(ge=0)
    dupes_removed: int = Field(ge=0)
    flagged: int = Field(ge=0)
    rejected: int = Field(ge=0)
    issues: list[dict[str, JsonValue]] = Field(default_factory=list)


class ImportBatch(Contract):
    id: UUID
    user_id: UUID
    filename: str
    mapping_json: dict[str, str]
    quality_report_json: QualityReport
    imported_at: datetime


class Cycle(Contract):
    id: UUID
    user_id: UUID
    start_event_id: UUID
    next_start_event_id: UUID
    start_date: date
    next_start_date: date
    length_days: int = Field(gt=0)
    period_days: int | None = Field(default=None, gt=0)
    quality_weight: Weight
    gap_status: Literal["confirmed", "unconfirmed", "skipped_confirmed"]

    @model_validator(mode="after")
    def consistent_length(self):
        if (self.next_start_date - self.start_date).days != self.length_days:
            raise ValueError("length_days must equal the interval between starts")
        return self


class FeatureSnapshot(Contract):
    id: UUID
    user_id: UUID
    computed_at: datetime
    as_of_date: date
    window_cycles: int = Field(ge=0)
    features_json: dict[str, JsonValue]
    input_event_ids: list[UUID]
    config_version: str


class Contribution(Contract):
    feature: str
    value: float
    effect: float
    text: str


class InferenceOutput(Contract):
    contract_version: Literal["1.0.0"] = CONTRACT_VERSION
    status: Literal["estimated", "insufficient_data", "out_of_scope", "urgent_interrupt"]
    stage_probs: dict[Stage, Weight]
    top_stage: Stage | None
    confidence: Literal["low", "medium", "high"] | None
    maturity: Literal["L0", "L1", "L2", "L3"]
    contributions: list[Contribution]
    confounders_applied: list[str]
    what_would_help: list[str]
    model_version: str
    limitations: list[str]
    gate_reason: str | None = None

    @model_validator(mode="after")
    def coherent_result(self):
        if self.status in {"out_of_scope", "urgent_interrupt", "insufficient_data"}:
            if self.stage_probs or self.top_stage is not None or self.confidence is not None or self.contributions:
                raise ValueError("Abstained outputs must not contain an estimate")
            if not self.gate_reason:
                raise ValueError("Abstained outputs require gate_reason")
        else:
            if not self.stage_probs or abs(sum(self.stage_probs.values()) - 1) > 1e-6:
                raise ValueError("Stage probabilities must sum to one")
            if self.top_stage not in self.stage_probs or self.confidence is None:
                raise ValueError("An estimate requires top_stage and confidence")
            if self.stage_probs[self.top_stage] != max(self.stage_probs.values()):
                raise ValueError("top_stage must have the highest probability")
            if self.maturity in {"L0", "L1"} and self.confidence != "low":
                raise ValueError("L0 and L1 estimates are capped at low confidence")
        return self


class InferenceResult(Contract):
    id: UUID
    user_id: UUID
    snapshot_id: UUID
    created_at: datetime
    result_json: InferenceOutput


class Alert(Contract):
    id: UUID
    user_id: UUID
    rule_id: str
    level: Level
    evidence_json: dict[str, JsonValue]
    shown_at: datetime
    acknowledged_at: datetime | None = None


class KnowledgeBaseEntry(Contract):
    id: str
    category: Literal["food", "movement", "watch"]
    title: str
    body: str
    rationale: str
    stage_tags: list[Stage]
    symptom_triggers: list[str]
    evidence_level: Literal["guideline_backed", "emerging_evidence", "general_wellness"]
    source_citation: str
    cautions: list[str]
    dietary_tags: list[str]
    min_age: int = Field(ge=0)
    max_age: int | None = Field(default=None, ge=0)
    adolescent_safe: bool
    review_status: Literal["pending", "reviewed"]
    enabled: bool = False

    @model_validator(mode="after")
    def reviewed_before_enabled(self):
        if self.enabled and (self.review_status != "reviewed" or not self.source_citation.strip()):
            raise ValueError("Enabled entries require review and a source citation")
        if self.max_age is not None and self.max_age < self.min_age:
            raise ValueError("max_age must not precede min_age")
        return self


class RecommendationLog(Contract):
    id: UUID
    user_id: UUID
    kb_entry_id: str
    inference_result_id: UUID
    shown_at: datetime
    feedback: Literal["helpful", "not_for_me"] | None = None


CONTRACTS = {
    "user": User, "user_context": UserContext, "event": Event,
    "import_batch": ImportBatch, "cycle": Cycle,
    "feature_snapshot": FeatureSnapshot, "inference_output": InferenceOutput,
    "inference_result": InferenceResult, "alert": Alert,
    "kb_entry": KnowledgeBaseEntry, "recommendation_log": RecommendationLog,
}
