"""Rules and knowledge retrieval for the closed synthetic scenarios."""

from datetime import datetime
from uuid import uuid4

from app.contracts import Alert, KnowledgeBaseEntry, Stage
from app.intelligence.config import IntelligenceConfig
from app.intelligence.features import Features, SYMPTOM_ALIASES
from app.intelligence.invented import DemoCues


def demo_alerts(
    features: Features, config: IntelligenceConfig, cues: DemoCues, now: datetime,
) -> list[Alert]:
    flows = [event for event in features.recent_events if event.type == "flow"]
    bleeding = [str(event.id) for event in flows if event.payload_json["level"] != "none"]
    heavy = [str(event.id) for event in flows if event.payload_json["level"] in {"heavy", "very_heavy"}]
    pain = [
        str(event.id) for event in features.recent_events if event.type == "symptom"
        and event.payload_json["name"] in {"pain", "cramps"}
    ]
    signals = {
        "synthetic_urgent_cue": (cues.urgent, []),
        "bleeding_after_declared_stop": (
            features.declarations.get("period_status") == "stopped_12_months" and bool(bleeding), bleeding,
        ),
        "heavy_flow_affects_daily_life": (bool(heavy) and cues.heavy_flow_affects_daily_life, heavy),
        "unusually_severe_pain_unrelieved": (bool(pain) and cues.unusually_severe_pain_unrelieved, pain),
    }
    alerts = []
    for rule in config.rules.rules:
        matched, event_ids = signals[rule.predicate]
        if matched:
            source = config.sources.get(rule.source_id)
            alerts.append(Alert(
                id=uuid4(), user_id=features.snapshot.user_id, rule_id=rule.id,
                level=rule.level, shown_at=now, evidence_json={
                    "predicate": rule.predicate, "event_ids": event_ids, "message": rule.message,
                    "synthetic": True, "review_status": "pending",
                    "source_citation": str(source.url) if source is not None else None,
                },
            ))
    return sorted(alerts, key=lambda alert: (alert.level != "seek_care_now", alert.rule_id))


def retrieve_plan(
    features: Features, stage: Stage, config: IntelligenceConfig,
) -> list[KnowledgeBaseEntry]:
    age = features.context.age
    diet = features.context.diet or "vegan"
    eligible = [
        item for item in config.knowledge.entries
        if stage in item.stage_tags and age >= item.min_age
        and (item.max_age is None or age <= item.max_age)
        and (age >= 18 or item.adolescent_safe)
        and (not item.dietary_tags or diet in item.dietary_tags)
        and (not item.symptom_triggers or any(
            SYMPTOM_ALIASES.get(name, name) in features.symptoms for name in item.symptom_triggers
        ))
    ]
    eligible.sort(key=lambda item: (
        not any(SYMPTOM_ALIASES.get(name, name) in features.symptoms for name in item.symptom_triggers),
        -item.priority, item.id,
    ))
    plan = []
    for category, limit in (("food", 3), ("movement", 2), ("watch", 1)):
        selected = [item for item in eligible if item.category == category][:limit]
        plan.extend(KnowledgeBaseEntry.model_validate(item.model_dump(exclude={"source_id", "priority"}))
                    for item in selected)
    return plan
