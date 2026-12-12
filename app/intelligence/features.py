"""Rebuild reproducible features from active observations and dated declarations."""

from collections import defaultdict
from dataclasses import asdict, dataclass
from datetime import date, datetime
from math import sqrt
from statistics import fmean, median
from uuid import uuid4

from app.contracts import Event, FeatureSnapshot, Source, User, UserContext
from app.cycles import derive_cycles, derive_starts
from app.ingestion.models import StartBoundary
from app.intelligence.model import CYCLE_FEATURES, digest
from app.profiles import age_at, scope_reasons
from app.storage import GapResolution

FEATURE_VERSION = "bearing-features-1"
CYCLE_WINDOW = 12
SYMPTOM_WINDOW = 28
SHIFT_DAYS = 7
SHIFT_WINDOW = 10
LONG_DAYS = 60
SYMPTOM_ALIASES = {"hot_flushes": "hot_flashes", "sleep_disruption": "poor_sleep"}


def feature_config_digest(quality: dict) -> str:
    return digest({
        "feature_version": FEATURE_VERSION, "quality": quality,
        "cycle_window": CYCLE_WINDOW, "symptom_window": SYMPTOM_WINDOW,
        "shift_days": SHIFT_DAYS, "shift_window": SHIFT_WINDOW, "long_days": LONG_DAYS,
    })


@dataclass(frozen=True)
class CaptureContext:
    age: int
    scope_reasons: list[str]
    unknown_declarations: list[str]
    diet: str | None
    cycle_multiplier: float
    confounders: list[str]


@dataclass(frozen=True)
class Features:
    snapshot: FeatureSnapshot
    context: CaptureContext
    declarations: dict
    adjusted: dict[str, float]
    maturity: str
    effective_cycles: float
    pending_gaps: int
    recalled_cycles: int
    mean_cycle_quality: float | None
    symptoms: frozenset[str]
    recent_events: list[Event]


def build_features(
    user: User, contexts: list[UserContext], events: list[Event], resolutions: list[GapResolution],
    today: date, computed_at: datetime, quality: dict, config_version: str,
) -> Features:
    age = age_at(user.dob, today)
    active_contexts = [item for item in contexts
                       if item.valid_from <= today and (item.valid_to is None or today <= item.valid_to)]
    declarations = {
        item.kind: item.value_json
        for item in sorted(active_contexts, key=lambda item: (item.valid_from, str(item.id)))
    }
    context = _capture_context(age, declarations)
    dated = [event for event in events if user.dob <= event.event_date <= today]
    source_events = [event for event in dated if event.type in {"period_start", "period_end", "flow"}]
    recent = [event for event in dated if (today - event.event_date).days < SYMPTOM_WINDOW
              and event.type in {"symptom", "flow"}]

    starts = derive_starts(source_events)
    cycles = derive_cycles(
        user.id, source_events, {row.interval for row in resolutions},
        quality["gap_review"]["threshold_days"], starts=starts,
    )[-CYCLE_WINDOW:]
    boundary_by_date = {boundary.date: boundary for boundary in starts}
    by_id = {event.id: event for event in source_events}
    intervals = []
    for cycle in cycles:
        start = boundary_by_date[cycle.start_date]
        end = boundary_by_date[cycle.next_start_date]
        first = _boundary(start, by_id)
        second = _boundary(end, by_id)
        shortest = max(1, (second[1] - first[2]).days)
        longest = max(shortest, (second[2] - first[1]).days)
        recalled = bool(first[0]["recalls"] or second[0]["recalls"])
        intervals.append({
            "start": first[0], "end": second[0], "length_days": cycle.length_days,
            "min_length_days": shortest, "max_length_days": longest,
            "period_days": cycle.period_days, "quality_weight": cycle.quality_weight,
            "gap_status": cycle.gap_status, "flags": cycle.flags, "eligible": cycle.eligible,
            "recalled": recalled,
            "effective_count": (quality["maturity"]["recalled_cycle_weight"] if recalled else 1.0)
            if cycle.eligible else 0.0,
        })

    eligible = [interval for interval in intervals if interval["eligible"]]
    pairs = _consecutive_differences(intervals)
    lengths = [interval["length_days"] for interval in eligible]
    weights = [interval["quality_weight"] for interval in eligible]
    average_quality = fmean(weights) if weights else None
    weighted_mean, weighted_sd, cv = _weighted_statistics(lengths, weights)
    recent_shift_count = sum(
        pair["min_difference_days"] >= SHIFT_DAYS and pair["first_index"] >= len(intervals) - SHIFT_WINDOW
        for pair in pairs
    )
    long_count = sum(interval["min_length_days"] >= LONG_DAYS for interval in eligible)
    symptom_days, symptom_signals = _symptoms(recent, today)
    raw = {
        "cycle_variability": min(cv / 0.5, 1.0) if cv is not None else 0.0,
        "recurrent_cycle_shift": float(recent_shift_count >= 2),
        "confirmed_long_interval": float(long_count > 0),
        "vasomotor_signal": symptom_signals["vasomotor_signal"],
        "sleep_disruption_signal": symptom_signals["sleep_disruption_signal"],
    }
    before_maturity = raw | {name: raw[name] * (average_quality or 0.0) * context.cycle_multiplier
                             for name in CYCLE_FEATURES}
    effective = sum(interval["effective_count"] for interval in eligible)
    maturity = maturity_for(effective, quality["maturity"])
    adjusted = dict.fromkeys(before_maturity, 0.0) if maturity == "L0" else before_maturity
    pending = len(cycles) - len(eligible)
    recalled = sum(interval["recalled"] for interval in eligible)
    window_pairs = {(cycle.start_date, cycle.next_start_date) for cycle in cycles}
    audit = {
        "feature_version": FEATURE_VERSION,
        "age": age,
        "raw": raw,
        "pre_maturity_adjusted": before_maturity,
        "adjusted": adjusted,
        "cycle_intervals": intervals,
        "consecutive_differences": pairs,
        "weighted_cycle_length_cv": cv,
        "weighted_mean_cycle_length_days": weighted_mean,
        "weighted_sd_cycle_length_days": weighted_sd,
        "median_cycle_length_days": median(lengths) if lengths else None,
        "cycle_length_range_days": max(lengths) - min(lengths) if len(lengths) > 1 else None,
        "cycle_length_trend_days_per_interval": _trend(intervals),
        "sustained_shift_events": recent_shift_count,
        "confirmed_60_day_intervals": long_count,
        "eligible_cycles": len(eligible),
        "effective_cycles": effective,
        "pending_gaps": pending,
        "recalled_cycles": recalled,
        "mean_cycle_quality": average_quality,
        "observed_symptom_days": symptom_days,
        "observed_symptom_days_per_week": {name: days / (SYMPTOM_WINDOW / 7) for name, days in symptom_days.items()},
        "symptom_window_days": SYMPTOM_WINDOW,
        "symptom_frequency_basis": "observed days; unlogged days are unknown",
        "context": asdict(context),
        "context_inputs": [item.model_dump(mode="json") for item in active_contexts],
        "gap_resolutions": [
            {"start_date": row.start_date.isoformat(), "next_start_date": row.next_start_date.isoformat(),
             "recorded_at": row.recorded_at.isoformat()}
            for row in resolutions if row.interval in window_pairs
        ],
    }
    snapshot = FeatureSnapshot(
        id=uuid4(), user_id=user.id, computed_at=computed_at, as_of_date=today,
        window_cycles=len(cycles), features_json=audit,
        input_event_ids=sorted({event.id for event in source_events + recent}), config_version=config_version,
    )
    return Features(snapshot, context, declarations, adjusted, maturity, effective, pending, recalled,
                    average_quality, frozenset(symptom_days), recent)


def maturity_for(effective: float, thresholds: dict) -> str:
    for level in ("L3", "L2", "L1"):
        if effective >= thresholds[level]:
            return level
    return "L0"


def _values(value) -> set:
    if isinstance(value, str):
        return {value}
    if isinstance(value, list):
        return {item for item in value if isinstance(item, str)}
    return set()


def _capture_context(age: int, declarations: dict) -> CaptureContext:
    medication = _values(declarations.get("medication"))
    contraception = _values(declarations.get("contraception"))
    hormones = medication | contraception
    if _values(declarations.get("hormone_therapy")) & {"active", "hormone_therapy"}:
        hormones.add("hormone_therapy")
    conditions = _values(declarations.get("condition"))
    flags = []
    multiplier = 1.0
    unknown = [kind for kind in ("pregnancy_status", "period_status")
               if declarations.get(kind) in (None, "unknown")]
    if not hormones or "unknown" in hormones:
        unknown.append("medication")
        flags.append("medication_status_unknown")
        multiplier = 0.5
    if hormones & {"hormonal_contraception", "hormone_therapy"}:
        flags.append("hormonal_medication")
        multiplier = 0.0
    if "copper_iud" in hormones:
        flags.append("copper_iud")
    for present, kind, factor in (
        ("recent_hormonal_stop" in hormones, "recent_hormonal_stop", 0.5),
        ("pcos" in conditions, "pcos", 0.5),
        ("thyroid_condition" in conditions, "thyroid_condition", 0.65),
    ):
        if present:
            flags.append(kind)
            multiplier = min(multiplier, factor)
    diet = declarations.get("diet")
    return CaptureContext(
        age, scope_reasons(age, declarations), unknown,
        diet if diet in ("omnivore", "vegetarian", "vegan") else None, multiplier, flags,
    )


def _boundary(boundary: StartBoundary, events: dict) -> tuple[dict, date, date]:
    recalls = []
    earliest = latest = boundary.date
    for event_id in boundary.event_ids:
        event = events[event_id]
        if event.source == Source.RECALLED:
            low = event.payload_json["earliest_date"]
            high = event.payload_json["latest_date"]
            earliest = min(earliest, date.fromisoformat(low))
            latest = max(latest, date.fromisoformat(high))
            recalls.append({"event_id": str(event.id), "earliest_date": low, "latest_date": high})
    return {
        "date": boundary.date.isoformat(), "date_uncertainty_days": boundary.date_uncertainty_days,
        "event_ids": [str(event_id) for event_id in boundary.event_ids],
        "sources": list(boundary.sources), "quality_weight": boundary.quality_weight,
        "recalls": recalls,
    }, earliest, latest


def _consecutive_differences(intervals: list[dict]) -> list[dict]:
    pairs = []
    for index, (left, right) in enumerate(zip(intervals, intervals[1:])):
        if not left["eligible"] or not right["eligible"]:
            continue
        pairs.append({
            "first_index": index, "second_index": index + 1,
            "midpoint_difference_days": abs(left["length_days"] - right["length_days"]),
            "min_difference_days": max(0, left["min_length_days"] - right["max_length_days"],
                                       right["min_length_days"] - left["max_length_days"]),
        })
    return pairs


def _weighted_statistics(
    lengths: list[int], weights: list[float],
) -> tuple[float | None, float | None, float | None]:
    total = sum(weights)
    if total == 0:
        return None, None, None
    mean = sum(length * weight for length, weight in zip(lengths, weights)) / total
    if len(lengths) < 2:
        return mean, None, None
    variance = sum(weight * (length - mean) ** 2 for length, weight in zip(lengths, weights)) / total
    deviation = sqrt(variance)
    return mean, deviation, deviation / mean


def _trend(intervals: list[dict]) -> float | None:
    observed = [(index, item["length_days"]) for index, item in enumerate(intervals) if item["eligible"]]
    if len(observed) < 2:
        return None
    position = fmean(index for index, _ in observed)
    average = fmean(days for _, days in observed)
    covariance = sum((index - position) * (days - average) for index, days in observed)
    return covariance / sum((index - position) ** 2 for index, _ in observed)


def _symptoms(recent: list[Event], today: date) -> tuple[dict[str, int], dict[str, float]]:
    by_day = defaultdict(list)
    for event in recent:
        if event.type == "symptom":
            name = event.payload_json["name"]
            by_day[(SYMPTOM_ALIASES.get(name, name), event.event_date)].append(event)
    days = defaultdict(int)
    vasomotor = {}
    sleep = {}
    for (name, day), observations in by_day.items():
        days[name] += 1
        severity = max(event.payload_json.get("severity", 3) for event in observations)
        weight = min(event.quality_weight for event in observations)
        recency = 1.0 - (today - day).days / SYMPTOM_WINDOW
        signal = (severity / 5) * weight * recency
        if name in {"hot_flashes", "night_sweats"}:
            vasomotor[day] = max(vasomotor.get(day, 0.0), signal)
        elif name == "poor_sleep":
            sleep[day] = signal
    return dict(sorted(days.items())), {
        "vasomotor_signal": min(sum(vasomotor.values()) / 3, 1.0),
        "sleep_disruption_signal": min(sum(sleep.values()) / 3, 1.0),
    }
