"""Descriptive history for local education cards."""

from bisect import bisect_right
from collections import defaultdict
from datetime import timedelta

from app.cycles import derive_cycles, derive_starts

DIARY_SYMPTOMS = ("mood_changes", "low_mood", "bloating", "headache")
DIARY_WINDOW_DAYS = 7


def reading_history(user_id, events, today, resolved, threshold):
    cutoff = today - timedelta(days=182)
    dated = [event for event in events if cutoff <= event.event_date <= today]
    # Keep uncertain starts in the sequence so intervals cannot bridge over them.
    starts = derive_starts(dated)
    exact = {start.date for start in starts if not start.from_flow and not start.date_uncertainty_days}
    cycles = derive_cycles(user_id, dated, resolved, threshold, starts=starts)
    recent = cycles[-3:]
    usable = [cycle for cycle in recent if cycle.eligible and {cycle.start_date, cycle.next_start_date} <= exact]
    points = [cycle.start_date for cycle in usable]
    heavy_cycles = set()
    pain_by_day = defaultdict(set)
    heavy_and_fatigue = defaultdict(set)
    observations_by_cycle = defaultdict(lambda: defaultdict(set))
    sleep_days = set()
    diary_by_cycle = defaultdict(lambda: defaultdict(set))
    for event in dated:
        day = event.event_date
        payload = event.payload_json
        symptom = payload.get("name") if event.type == "symptom" else None
        if symptom in {"poor_sleep", "sleep_disruption"} or (
            event.type == "checkin" and payload["answers"].get("sleep", 5) <= 2
        ):
            sleep_days.add(day)
        index = bisect_right(points, day) - 1
        if index < 0 or day >= usable[index].next_start_date:
            continue
        cycle_start = points[index]
        cycle = usable[index]
        if cycle.gap_status == "confirmed" and event.source == "logged_same_day" and symptom in DIARY_SYMPTOMS and (
            (cycle.next_start_date - day).days <= DIARY_WINDOW_DAYS and payload.get("severity")
        ):
            diary_by_cycle[cycle_start][symptom].add(day)
        if event.type == "flow" and payload.get("level") in {"heavy", "very_heavy"}:
            heavy_cycles.add(cycle_start)
            heavy_and_fatigue[cycle_start].add("flow")
            observations_by_cycle[cycle_start]["heavy"].add(day)
        if symptom in {"tiredness", "fatigue", "dizziness"}:
            heavy_and_fatigue[cycle_start].add("fatigue")
            observations_by_cycle[cycle_start][symptom].add(day)
        if symptom == "cramps":
            pain_by_day[(day - cycle_start).days + 1].add(cycle_start)
            observations_by_cycle[cycle_start]["cramps"].add(day)

    comparable = [cycle.length_days for cycle in cycles
                  if cycle.eligible and {cycle.start_date, cycle.next_start_date} <= exact]
    baseline = None
    if len(comparable) >= 4:
        prior = comparable[:-1][-6:]
        baseline = f"Your latest completed cycle was {comparable[-1]} days. Your previous comparable cycles ranged from {min(prior)} to {max(prior)} days."
    repeated_days = sorted(day for day, occurrences in pain_by_day.items() if len(occurrences) >= 2)
    combined = {start for start, terms in heavy_and_fatigue.items() if len(terms) == 2}
    topic_dates = {topic: defaultdict(set) for topic in ("heavy", "iron", "cramps", "preperiod_diary")}
    if len(diary_by_cycle) >= 2:
        for observations in diary_by_cycle.values():
            for term, dates in observations.items():
                topic_dates["preperiod_diary"][term].update(dates)
    for cycle_start, observations in observations_by_cycle.items():
        topic_dates["heavy"]["heavy"].update(observations["heavy"])
        if cycle_start in combined:
            for term in ("heavy", "tiredness", "fatigue", "dizziness"):
                topic_dates["iron"][term].update(observations[term])
        topic_dates["cramps"]["cramps"].update(
            day for day in observations["cramps"] if (day - cycle_start).days + 1 in repeated_days
        )
    return {
        "usable_cycles": len(usable), "heavy_cycles": len(heavy_cycles),
        "combined_cycles": len(combined), "topic_dates": topic_dates,
        "repeated_cramp_days": repeated_days, "sleep_days": len(sleep_days), "baseline": baseline,
        "diary_cycles": len(diary_by_cycle),
    }
