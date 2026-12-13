"""Decision engine shared by local capture and the synthetic simulation."""

from dataclasses import replace
from datetime import UTC, date, datetime
from uuid import uuid4

from app.contracts import Contribution, Event, InferenceOutput, InferenceResult, User, UserContext
from app.intelligence.config import IntelligenceConfig
from app.intelligence.decisions import demo_alerts, retrieve_plan
from app.intelligence.features import Features, build_features
from app.intelligence.invented import DEMO_DATE, DemoCues, InventedHistory, demo_history
from app.intelligence.model import CYCLE_FEATURES, MODEL_FEATURES, sigmoid
from app.intelligence.models import DecisionContext, InferenceRun, ModelExplanation, Scenario
from app.storage import GapResolution


def evaluate_demo(scenario: Scenario, config: IntelligenceConfig, checkpoint: str = "full") -> InferenceRun:
    _, run = evaluate_demo_record(scenario, config, checkpoint)
    return run


def evaluate_demo_record(
    scenario: Scenario, config: IntelligenceConfig, checkpoint: str,
) -> tuple[InventedHistory, InferenceRun]:
    history, as_of = checkpoint_history(scenario, config.quality, checkpoint)
    run = evaluate(history.user, history.contexts, history.events, history.gaps, as_of, config,
                   scenario=scenario, cues=history.cues)
    return history, run.model_copy(update={"checkpoint": checkpoint})


def checkpoint_history(
    scenario: Scenario, quality: dict, checkpoint: str = "full",
) -> tuple[InventedHistory, date]:
    history = demo_history(scenario, quality)
    if checkpoint == "full":
        return history, DEMO_DATE
    if scenario not in {"hero", "adolescent", "reproductive_pcos"}:
        raise ValueError("earlier checkpoints are available for the three main invented personas only")
    starts = sorted(item.event_date for item in history.events if item.type == "period_start")
    cutoff = starts[0] if checkpoint == "starting" else starts[min(3, len(starts) - 1)]
    # Declarations apply from the beginning of the invented record.
    contexts = [item.model_copy(update={"valid_from": min(item.valid_from, cutoff)}) for item in history.contexts]
    events = [item for item in history.events if item.event_date <= cutoff]
    gaps = [item for item in history.gaps if item.next_start_date <= cutoff]
    return replace(history, contexts=contexts, events=events, gaps=gaps, cues=DemoCues()), cutoff


def evaluate(
    user: User, contexts: list[UserContext], events: list[Event], gaps: list[GapResolution],
    today: date, config: IntelligenceConfig, *,
    scenario: Scenario | None = None, cues: DemoCues = DemoCues(),
) -> InferenceRun:
    synthetic = scenario is not None
    now = datetime.now(UTC)
    version = config.demo_digest if synthetic else config.ordinary_digest
    features = build_features(user, contexts, events, gaps, today, now, config.quality, f"bearing:{version}")
    alerts = demo_alerts(features, config, cues, now) if synthetic else []
    context = features.context
    limits = [
        "Synthetic simulation with invented people and model probabilities.",
        "Clinical and recommendation candidates shown here are pending qualified review.",
        "Observed symptoms reflect the available logs and unlogged days are unknown.",
    ] if synthetic else [
        "A reviewed stage model is unavailable for local profiles.",
        "Clinical escalation was not assessed. An empty alerts list reports disabled rules.",
        "Observed symptoms reflect the available logs and unlogged days are unknown.",
    ]
    if synthetic and "pcos" in context.confounders:
        limits.append("The PCOS evidence discount is an engineering simulation assumption; cycle-based STRAW+10 staging criteria do not apply to PCOS.")
    base = {
        "maturity": features.maturity,
        "confounders_applied": [item for item in context.confounders if item != "copper_iud"],
        "what_would_help": _suggest_inputs(features), "limitations": limits,
        "model_version": config.model.version if synthetic else "reviewed-model-unavailable",
    }
    model = None
    urgent = next((alert for alert in alerts if alert.level == "seek_care_now"), None)
    if urgent:
        result = _abstain(base | {"what_would_help": []}, "urgent_interrupt",
                          str(urgent.evidence_json["predicate"]))
    elif context.scope_reasons:
        result = _abstain(base | {"what_would_help": []}, "out_of_scope", context.scope_reasons[0])
    elif not synthetic:
        result = _abstain(base, "insufficient_data", "reviewed_model_unavailable")
    elif {"pregnancy_status", "period_status"} & set(context.unknown_declarations):
        result = _abstain(base, "insufficient_data", "declared_status_unknown")
    elif context.age < 18:
        result = InferenceOutput(
            **base, status="estimated", stage_probs={"adolescent": 1.0}, top_stage="adolescent",
            confidence="low", contributions=[],
        )
    else:
        result, model = _score(features, base, config)

    plan = retrieve_plan(features, result.top_stage, config) if synthetic and result.top_stage else []
    decision_context = None
    if synthetic and context.age < 18:
        tiredness = features.snapshot.features_json['observed_symptom_days'].get('tiredness', 0)
        decision_context = DecisionContext(
            title="A record to talk through together",
            observation=f"This invented record includes tiredness on {tiredness} logged {'day' if tiredness == 1 else 'days'} in the last 28 days. Recalled dates keep their uncertainty.",
            boundary="This does not assess iron deficiency or classify a cycle as normal. Age-based stage and unreviewed demonstration content are not a diagnosis.",
            trusted_adult=True, source_citations=[str(config.sources['who_anaemia'].url), str(config.sources['nhs_heavy_periods'].url)],
        )
    elif synthetic and scenario == "reproductive_pcos":
        pain = features.snapshot.features_json['observed_symptom_days'].get('pain', 0)
        decision_context = DecisionContext(
            title="Make room for the whole history",
            observation=f"PCOS is declared in this invented profile, not inferred. Pain appears on {pain} logged {'day' if pain == 1 else 'days'} in the last 28 days.",
            boundary="The simulation discounts cycle evidence for the declared condition. It does not detect PCOS or endometriosis; use the record summary to discuss symptoms and their impact.",
            source_citations=[str(config.sources[key].url) for key in ("nhs_period_pain", "straw10")],
        )
    return InferenceRun(
        synthetic=synthetic, scenario=scenario, snapshot=features.snapshot, model=model,
        result=InferenceResult(id=uuid4(), user_id=user.id, snapshot_id=features.snapshot.id,
                               created_at=now, result_json=result),
        plan=plan, alerts=alerts, config_digest=version, decision_context=decision_context,
    )


def _score(
    features: Features, base: dict, config: IntelligenceConfig,
) -> tuple[InferenceOutput, ModelExplanation]:
    artifact = config.model
    offset = artifact.offset_for(features.context.age)
    contributions = [
        Contribution(
            feature=name, value=features.adjusted[name],
            effect=features.adjusted[name] * artifact.coefficients[name],
            text=_describe_feature(name, features, artifact.coefficients[name]),
        )
        for name in MODEL_FEATURES
    ]
    evidence = sum(item.effect for item in contributions)
    probability = sigmoid(offset + evidence)
    margin = 2.0 * abs(probability - 0.5)
    confidence, basis = _confidence(features, margin)
    model = ModelExplanation(age_log_odds_offset=offset, evidence_log_odds=evidence,
                             total_log_odds=offset + evidence, artifact_digest=artifact.artifact_digest,
                             evidence_gate="prior_only" if features.maturity == "L0" else "adjusted_features",
                             probability_margin=margin, confidence_basis=basis)
    result = InferenceOutput(
        **base, status="estimated",
        stage_probs={"reproductive": 1.0 - probability, "perimenopause": probability},
        top_stage="perimenopause" if probability > 0.5 else "reproductive",
        confidence=confidence, contributions=contributions,
    )
    return result, model


def _describe_feature(name: str, features: Features, coefficient: float) -> str:
    audit = features.snapshot.features_json
    lengths = [interval["length_days"] for interval in audit["cycle_intervals"] if interval["eligible"]]
    if name == "cycle_variability":
        observation = f"Eligible interval lengths range from {min(lengths)} to {max(lengths)} days." if lengths else (
            "There are zero eligible interval lengths to compare."
        )
    elif name == "recurrent_cycle_shift":
        observation = (f"In the latest ten interval positions, {audit['sustained_shift_events']} "
                       "adjacent eligible pairs differ by at least seven days across their plausible lengths.")
    elif name == "confirmed_long_interval":
        observation = (f"{audit['confirmed_60_day_intervals']} resolved intervals have a plausible "
                       "lower bound of at least 60 days.")
    else:
        days = audit["observed_symptom_days"]
        if name == "vasomotor_signal":
            observation = (f"Across 28 days, the logs show hot flashes on {days.get('hot_flashes', 0)} "
                           f"days and night sweats on {days.get('night_sweats', 0)} days.")
        else:
            observation = f"The logs show disrupted sleep on {days.get('poor_sleep', 0)} of the past 28 days."
    if features.maturity == "L0":
        explanation = "There are too few recorded cycles, so this example uses age alone."
    elif name in CYCLE_FEATURES and features.context.cycle_multiplier == 0:
        explanation = "Declared hormonal medication masks this cycle input."
    elif coefficient == 0:
        explanation = "This feature's fitted coefficient is zero."
    elif features.adjusted[name] > 0:
        explanation = "This adjusted input increases the simulated log-odds."
    else:
        explanation = "This input contributed zero to the simulated log-odds."
    return f"{observation} {explanation}"


def _abstain(base: dict, status: str, reason: str) -> InferenceOutput:
    return InferenceOutput(
        **base, status=status, gate_reason=reason, stage_probs={}, top_stage=None,
        confidence=None, contributions=[],
    )


def _confidence(features: Features, margin: float) -> tuple[str, dict[str, str]]:
    maturity_cap = {"L0": "low", "L1": "low", "L2": "medium", "L3": "high"}[features.maturity]
    margin_cap = "low" if margin < 0.2 else ("medium" if margin < 0.5 else "high")
    quality = features.mean_cycle_quality or 0.0
    quality_cap = "high"
    if (features.context.cycle_multiplier == 0 or "medication" in features.context.unknown_declarations
            or quality < 0.65):
        quality_cap = "low"
    elif (features.context.cycle_multiplier < 1 or features.recalled_cycles
          or features.pending_gaps or quality < 0.8):
        quality_cap = "medium"
    basis = {"maturity": maturity_cap, "probability_margin": margin_cap, "inputs": quality_cap}
    return min(basis.values(), key=("low", "medium", "high").index), basis


def _suggest_inputs(features: Features) -> list[str]:
    suggestions = []
    if features.context.unknown_declarations:
        suggestions.append("Clarify the recorded period, pregnancy or medication context where it is unknown.")
    if features.pending_gaps:
        suggestions.append("Review flagged gaps and add a missing start when you remember one.")
    if features.recalled_cycles:
        suggestions.append("Refine an uncertain date range if you find a dated record.")
    if features.effective_cycles < 6:
        suggestions.append("Add period start dates you can confirm to build completed intervals.")
    suggestions.append("Keep dated symptom observations, including how they affect your usual activities.")
    return suggestions
