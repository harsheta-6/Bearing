from datetime import date
from typing import Literal

from pydantic import Field, HttpUrl, model_validator

from app.contracts import Alert, Contract, FeatureSnapshot, InferenceResult, KnowledgeBaseEntry
from app.intelligence.library import Reading

Scenario = Literal[
    "hero", "hero_hormonal", "hero_copper", "reproductive_pcos", "sparse", "adolescent",
    "urgent_out_of_scope", "postmenopausal_bleeding", "unknown_context", "hero_vegan",
]


class CurrentInferenceRequest(Contract):
    """An empty request for an assessment of the current stored state."""


class DemoInferenceRequest(Contract):
    scenario: Scenario
    checkpoint: Literal["starting", "growing", "full"] = "full"


class ModelExplanation(Contract):
    age_log_odds_offset: float
    evidence_log_odds: float
    total_log_odds: float
    artifact_digest: str
    evidence_gate: Literal["prior_only", "adjusted_features"]
    probability_margin: float = Field(ge=0, le=1)
    confidence_basis: dict[str, Literal["low", "medium", "high"]]


class DecisionContext(Contract):
    title: str
    observation: str
    boundary: str
    trusted_adult: bool = False
    source_citations: list[str] = Field(default_factory=list)
    review_status: Literal["pending"] = "pending"


class InferenceRun(Contract):
    synthetic: bool
    scenario: Scenario | None = None
    checkpoint: Literal["starting", "growing", "full"] | None = None
    snapshot: FeatureSnapshot
    result: InferenceResult
    model: ModelExplanation | None = None
    plan: list[Reading] = Field(default_factory=list)
    alerts: list[Alert] = Field(default_factory=list)
    config_digest: str
    decision_context: DecisionContext | None = None


class EvidenceSource(Contract):
    id: str = Field(pattern=r"^[a-z0-9_]+$")
    title: str = Field(min_length=1)
    url: HttpUrl
    checked_at: date
    review_status: Literal["pending"]
    qualified_reviewer: None

    @model_validator(mode="after")
    def secure_source(self):
        if self.url.scheme != "https":
            raise ValueError("evidence sources must use HTTPS")
        return self


class EvidenceSources(Contract):
    version: str
    sources: list[EvidenceSource]


Predicate = Literal[
    "synthetic_urgent_cue", "bleeding_after_declared_stop", "heavy_flow_affects_daily_life",
    "unusually_severe_pain_unrelieved",
]


class DemoRule(Contract):
    id: str = Field(pattern=r"^[a-z0-9_]+$")
    predicate: Predicate
    level: Literal["seek_care_now", "see_doctor_soon"]
    message: str = Field(min_length=1)
    source_id: str | None = None
    review_status: Literal["pending"] = "pending"
    enabled: Literal[False] = False

    @model_validator(mode="after")
    def constrain_urgency(self):
        if self.predicate == "synthetic_urgent_cue":
            if self.level != "seek_care_now" or self.source_id is not None:
                raise ValueError("the synthetic precedence cue has its own interrupt with no clinical source")
        elif self.level != "see_doctor_soon" or not self.source_id:
            raise ValueError("sourced candidate rules require a source and the see-doctor-soon level")
        return self


class DemoRules(Contract):
    version: str
    rules: list[DemoRule]


class DemoKnowledgeEntry(KnowledgeBaseEntry):
    status: Literal["draft"] = "draft"
    source_id: str
    priority: int = Field(ge=0, le=100)
    review_status: Literal["pending"] = "pending"
    enabled: Literal[False] = False


class DemoKnowledgeBase(Contract):
    version: str
    entries: list[DemoKnowledgeEntry]
