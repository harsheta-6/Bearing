"""Derive cycle boundaries and intervals from currently active observations."""

from collections import defaultdict
from datetime import date
from uuid import NAMESPACE_URL, UUID, uuid5

from app.contracts import Event
from app.ingestion.models import CycleView, StartBoundary

SHORT_INTERVAL_DAYS = 15
LONG_OUTLIER_DAYS = 120
FLOW_CONTINUATION_DAYS = 2


def derive_starts(events: list[Event]) -> list[StartBoundary]:
    explicit = defaultdict(list)
    flow_dates = defaultdict(list)
    for event in events:
        if event.type == "period_start":
            explicit[event.event_date].append(event)
        elif event.type == "flow":
            flow_dates[event.event_date].append(event)

    from_flow = {}
    last_flow_date = None
    started = False
    for day, entries in sorted(flow_dates.items()):
        observations = [event for event in entries if event.payload_json["level"] != "none"]
        if not observations:
            last_flow_date = None
            started = False
            continue
        if last_flow_date is None or (day - last_flow_date).days > FLOW_CONTINUATION_DAYS:
            started = False
        bleeding = [event for event in observations if event.payload_json["level"] != "spotting"]
        if bleeding and not started:
            from_flow[day] = bleeding
            started = True
        last_flow_date = day

    result = []
    for day in sorted(explicit.keys() | from_flow.keys()):
        day_starts = explicit.get(day, [])
        observations = day_starts + from_flow.get(day, [])
        anchor = min(day_starts or observations, key=lambda event: str(event.id))
        result.append(StartBoundary(
            date=day,
            anchor_event_id=anchor.id,
            event_ids=sorted(event.id for event in observations),
            from_flow=not day_starts,
            sources=sorted({event.source for event in observations}),
            quality_weight=min(event.quality_weight for event in observations),
            date_uncertainty_days=max(event.date_uncertainty_days for event in observations),
        ))
    return result


def interval_flags(days: int, gap_threshold: int) -> list[str]:
    if days > gap_threshold:
        return ["long_interval", "long_outlier"] if days > LONG_OUTLIER_DAYS else ["long_interval"]
    if days < SHORT_INTERVAL_DAYS:
        return ["short_interval"]
    return []


def derive_cycles(
    user_id: UUID, events: list[Event], resolved: set[tuple[date, date]], gap_threshold: int,
    *, starts: list[StartBoundary] | None = None,
) -> list[CycleView]:
    if starts is None:
        starts = derive_starts(events)
    durations = {event.event_date: event.payload_json["duration_days"] for event in events
                 if event.type == "period_start" and "duration_days" in event.payload_json}
    ends = sorted({event.event_date for event in events if event.type == "period_end"})
    cycles = []
    end_index = 0
    for current, following in zip(starts, starts[1:]):
        pair = (current.date, following.date)
        days = (following.date - current.date).days
        flags = interval_flags(days, gap_threshold)
        status = "confirmed"
        if "long_interval" in flags:
            status = "skipped_confirmed" if pair in resolved else "unconfirmed"
        while end_index < len(ends) and ends[end_index] < current.date:
            end_index += 1
        period_days = durations.get(current.date)
        if end_index < len(ends) and ends[end_index] < following.date:
            period_days = (ends[end_index] - current.date).days + 1
        cycles.append(CycleView(
            id=uuid5(NAMESPACE_URL, f"bearing:cycle:{user_id}:{current.date}:{following.date}"),
            user_id=user_id,
            start_event_id=current.anchor_event_id,
            next_start_event_id=following.anchor_event_id,
            start_date=current.date,
            next_start_date=following.date,
            length_days=days,
            period_days=period_days,
            quality_weight=min(current.quality_weight, following.quality_weight),
            gap_status=status,
            eligible=status != "unconfirmed",
            flags=flags,
        ))
    return cycles
