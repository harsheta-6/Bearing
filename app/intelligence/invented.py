"""Closed invented scenarios and helpers for generating synthetic histories."""

from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from uuid import NAMESPACE_URL, uuid5

from app.contracts import Event, Source, User, UserContext
from app.intelligence.models import Scenario
from app.storage import GapResolution

DEMO_DATE = date(2026, 12, 1)
HERO_INTERVALS = (29, 30, 34, 28, 39, 31, 43, 38, 65, 33)
HERO_SYMPTOMS = (
    (22, "night_sweats", 3), (16, "hot_flashes", 4), (11, "night_sweats", 4),
    (6, "night_sweats", 4), (3, "hot_flashes", 3),
    (14, "poor_sleep", 4), (7, "poor_sleep", 4), (2, "poor_sleep", 3),
)


@dataclass(frozen=True)
class DemoCues:
    urgent: bool = False
    heavy_flow_affects_daily_life: bool = False
    unusually_severe_pain_unrelieved: bool = False


@dataclass(frozen=True)
class InventedHistory:
    user: User
    contexts: list[UserContext]
    events: list[Event]
    gaps: list[GapResolution]
    cues: DemoCues = field(default_factory=DemoCues)


def invented_history(
    name: str, age: int, intervals: tuple[int, ...], symptoms: tuple[tuple[int, str, int], ...],
    quality: dict, *,
    date_of_run: date = DEMO_DATE,
    declarations: dict | None = None,
    pending: set[int] | None = None,
    recalls: dict[int, int] | None = None,
    flows: tuple[tuple[int, str], ...] = (),
    cues: DemoCues = DemoCues(),
    empty_starts: bool = False,
) -> InventedHistory:
    recorded_at = datetime.combine(date_of_run, time(12), UTC)
    user_id = uuid5(NAMESPACE_URL, f"bearing:invented:{name}")
    user = User(
        id=user_id, nickname=f"Synthetic {name}", dob=date_of_run.replace(year=date_of_run.year - age),
        adolescent_mode=13 <= age < 18, consent_version="synthetic-only", consent_at=recorded_at,
    )
    context_values = {
        "period_status": "menstruating", "pregnancy_status": "not_pregnant",
        "medication": ["none"], "condition": [], "surgical_history": [], "diet": "omnivore",
    } | (declarations or {})
    contexts = [
        UserContext(id=uuid5(user_id, kind), user_id=user_id, kind=kind, value_json=value,
                    source="onboarding", valid_from=date_of_run)
        for kind, value in context_values.items()
    ]
    starts = [] if empty_starts else [date_of_run - timedelta(days=10)]
    for length in reversed(intervals):
        starts.insert(0, starts[0] - timedelta(days=length))
    events = []
    for index, day in enumerate(starts):
        uncertain = (recalls or {}).get(index, 0)
        source = Source.RECALLED if uncertain else Source.IMPORTED
        payload = {
            "earliest_date": (day - timedelta(days=uncertain)).isoformat(),
            "latest_date": (day + timedelta(days=uncertain)).isoformat(),
        } if uncertain else {}
        events.append(Event(
            id=uuid5(user_id, f"start:{index}"), user_id=user_id, type="period_start", event_date=day,
            date_uncertainty_days=uncertain, payload_json=payload, source=source,
            quality_weight=quality["quality_weights"][source], recorded_at=recorded_at,
        ))
    for kind, observations in (
        ("symptom", [(ago, {"name": symptom, "severity": severity}) for ago, symptom, severity in symptoms]),
        ("flow", [(ago, {"level": level}) for ago, level in flows]),
    ):
        for index, (ago, payload) in enumerate(observations):
            source = Source.LOGGED_SAME_DAY if ago == 0 else Source.LOGGED_LATE
            events.append(Event(
                id=uuid5(user_id, f"{kind}:{index}"), user_id=user_id, type=kind,
                event_date=date_of_run - timedelta(days=ago), payload_json=payload,
                source=source, quality_weight=quality["quality_weights"][source], recorded_at=recorded_at,
            ))
    gaps = [
        GapResolution(start, next_start, recorded_at)
        for index, (start, next_start) in enumerate(zip(starts, starts[1:]))
        if (next_start - start).days > quality["gap_review"]["threshold_days"] and index not in (pending or set())
    ]
    return InventedHistory(user, contexts, events, gaps, cues)


def demo_history(scenario: Scenario, quality: dict) -> InventedHistory:
    hero_declarations = {
        "hero": {},
        "hero_hormonal": {"medication": ["hormonal_contraception"]},
        "hero_copper": {"medication": ["copper_iud"]},
        "hero_vegan": {"diet": "vegan"},
    }
    if scenario in hero_declarations:
        return invented_history(scenario, 45, HERO_INTERVALS, HERO_SYMPTOMS, quality,
                                declarations=hero_declarations[scenario])
    if scenario == "reproductive_pcos":
        return invented_history(
            scenario, 28, (32, 25, 62, 32, 41, 26, 33, 44, 27, 38),
            ((6, "pain", 4), (3, "acne", 3)), quality, declarations={"condition": ["pcos"]}, pending={2},
        )
    if scenario == "sparse":
        return invented_history(scenario, 43, (32, 51), ((5, "night_sweats", 3),), quality,
                                pending={1}, recalls={0: 7})
    if scenario == "adolescent":
        return invented_history(
            scenario, 15, (42, 35, 51), ((7, "tiredness", 3), (10, "cramps", 2)), quality,
            recalls={0: 7, 1: 7, 2: 7, 3: 7}, flows=((10, "heavy"),),
            cues=DemoCues(heavy_flow_affects_daily_life=True),
        )
    if scenario == "urgent_out_of_scope":
        return invented_history(
            scenario, 36, (), (), quality, declarations={"pregnancy_status": "pregnant"},
            cues=DemoCues(urgent=True), empty_starts=True,
        )
    if scenario == "postmenopausal_bleeding":
        return invented_history(
            scenario, 55, (), (), quality, declarations={"period_status": "stopped_12_months"},
            flows=((2, "spotting"),), empty_starts=True,
        )
    if scenario == "unknown_context":
        return invented_history(
            scenario, 45, HERO_INTERVALS, HERO_SYMPTOMS, quality,
            declarations={"pregnancy_status": "unknown", "medication": ["unknown"]},
        )
    raise ValueError("unknown built-in scenario")
