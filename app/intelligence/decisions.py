"""Rules and knowledge retrieval for the closed synthetic scenarios."""

from datetime import datetime
from uuid import uuid4

from app.contracts import Alert, Stage
from app.intelligence.config import IntelligenceConfig
from app.intelligence.features import Features
from app.intelligence.library import Reading, select, topics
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
) -> list[Reading]:
    signals = topics(features.recent_events, features.snapshot.as_of_date, features.context.age,
                     "pcos" in features.context.confounders)
    eligible = select(config.library, signals, features.context.age, features.context.diet, stage)
    plan = []
    for category, limit in (("food", 3), ("movement", 2), ("watch", 1)):
        candidates = [item for item in eligible if item.category == category]
        first_by_topic = {}
        for item in candidates:
            if item.symptom_triggers:
                first_by_topic.setdefault(item.symptom_triggers[0], item)
        distinct = list(first_by_topic.values())
        ordered = distinct + [item for item in candidates if item not in distinct]
        plan.extend(ordered[:limit])
    return plan
