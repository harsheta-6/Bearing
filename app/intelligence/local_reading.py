"""Connect local observations to authored, source-linked education."""

from datetime import timedelta

from app.intelligence.library import ReadingObservation, observed_days, topics_from_observations
from app.intelligence.reading_history import DIARY_SYMPTOMS, DIARY_WINDOW_DAYS

MATCHES = {
    "iron": ("heavy", "tiredness", "fatigue", "dizziness"),
    "heavy": ("heavy",),
    "cramps": ("cramps",),
    "sweats": ("night_sweats", "hot_flashes", "hot_flushes"),
    "sleep": ("poor_sleep", "sleep_disruption", "stress", "high_stress", "low_mood", "mood_changes"),
    "stress": ("stress", "high_stress", "low_mood", "mood_changes"),
    "fatigue": ("tiredness", "fatigue", "dizziness"),
    "training": ("heavy_training",),
    "irregular": ("irregular_cycles", "irregular_periods", "missed_three_periods"),
    "care": ("missed_three_periods", "no_period_three_months", "heavy_training", "restricted_eating"),
    "preperiod_diary": DIARY_SYMPTOMS,
    "hormonal_bleeding": ("bleeding",),
    "copper_bleeding": ("bleeding",),
}

READING_REASONS = {
    "iron": "You logged heavy flow and tiredness, low energy or dizziness within the same 28-day window.",
    "heavy": "You logged heavy flow in the last 28 days.",
    "cramps": "You logged cramps or pain recorded with cramps or menstrual flow.",
    "sweats": "You logged night sweats or hot flashes in the last 28 days.",
    "pcos": "You added a PCOS diagnosis to your profile.",
    "sleep": "You logged sleep difficulties, changes in mood or high stress in the last 28 days.",
    "stress": "You logged changes in mood or high stress in the last 28 days.",
    "bone": "This topic matches the age range in your profile.",
    "fatigue": "You logged tiredness, low energy or dizziness in the last 28 days.",
    "training": "You logged heavy training in the last 28 days.",
    "irregular": "You logged irregular or missed periods in the last 28 days.",
    "care": "You shared information about missed periods and training or restricted eating.",
    "hormonal_bleeding": "You logged bleeding and reported using hormonal contraception.",
    "copper_bleeding": "You logged bleeding and reported using a copper IUD.",
}


OBSERVATION_LABELS = {
    "heavy": "Heavy flow",
    "fatigue": "Fatigue or low energy",
    "cramps": "Cramps or pain recorded with flow",
    "poor_sleep": "Poor or interrupted sleep",
    "sleep_disruption": "Interrupted sleep",
    "stress": "Stress",
    "hot_flushes": "Hot flashes",
}


def iron_timing(observations):
    heavy = observations.get("heavy", set())
    tired = set().union(*(observations.get(term, set()) for term in ("tiredness", "fatigue", "dizziness")))
    same_days = len(heavy & tired)
    if same_days:
        return f"Heavy flow and tiredness, low energy or dizziness were logged together on {same_days} day{'s' if same_days != 1 else ''}."
    return "These observations appear on different dates. Their timing alone cannot show whether they are related."


def describe_observations(groups, ratings):
    details = []
    for term, days in groups.items():
        if term == "heavy" and len(days) > 1:
            run = longest = 1
            for earlier, later in zip(days, days[1:]):
                run = run + 1 if (later - earlier).days == 1 else 1
                longest = max(run, longest)
            if longest > 1:
                details.append(f"Your longest stretch of daily heavy-flow entries was {longest} consecutive days.")
        highest = max((ratings.get((term, day), 0) for day in days), default=0)
        if highest:
            label = "Pain and cramps" if term == "cramps" else term.replace("_", " ").capitalize()
            details.append(f"{label} reached {highest} out of 5 in the matched entries.")
    return " ".join(details) or None


def reading_for_profile(graph, events, today, age, contexts, diet, pause, history=None):
    observations = observed_days(events, today)
    flow_days = {event.event_date for event in events
                 if event.type == "flow" and event.payload_json["level"] not in {"none", "spotting"}}
    menstrual_pain = observations.get("pain", set()) & flow_days
    if menstrual_pain:
        observations["cramps"].update(menstrual_pain)
    observations.pop("pain", None)
    ratings = {}
    for event in events:
        if event.type != "symptom" or not event.payload_json.get("severity"):
            continue
        name = event.payload_json["name"]
        if name == "pain" and event.event_date in menstrual_pain:
            name = "cramps"
        key = name, event.event_date
        ratings[key] = max(ratings.get(key, 0), event.payload_json["severity"])
    signals = topics_from_observations(observations, age, "pcos" in contexts.get("condition", []))
    medications = contexts.get("medication") or []
    contraception = contexts.get("contraception")
    hormonal = contraception == "hormonal" or "hormonal_contraception" in medications
    copper = contraception == "copper_iud" or "copper_iud" in medications
    bleeding = {event.event_date for event in events if event.type == "flow"
                and event.payload_json["level"] != "none" and today - timedelta(days=27) <= event.event_date <= today}
    if bleeding and (hormonal or copper):
        observations["bleeding"] = bleeding
        if hormonal:
            signals.add("hormonal_bleeding")
        if copper:
            signals.add("copper_bleeding")
    history = history or {}
    historical = {}
    if not hormonal and history.get("diary_cycles", 0) >= 2:
        historical["preperiod_diary"] = (
            f"You rated symptoms in the {DIARY_WINDOW_DAYS} days before {history['diary_cycles']} recorded period starts."
        )
    if history.get("heavy_cycles", 0) >= 2:
        historical["heavy"] = (
            f"You logged heavy flow in {history['heavy_cycles']} of "
            f"{history['usable_cycles']} comparable recent cycles."
        )
    if history.get("combined_cycles", 0) >= 2:
        historical["iron"] = (
            f"You logged heavy flow and tiredness or dizziness in "
            f"{history['combined_cycles']} of {history['usable_cycles']} comparable recent cycles."
        )
    if history.get("repeated_cramp_days"):
        days = ", ".join(map(str, history["repeated_cramp_days"]))
        historical["cramps"] = f"You logged cramps on cycle day(s) {days} in more than one recent cycle."
    active_signals = signals.copy()
    signals.update(historical)
    if pause:
        signals.add("care")
    diet = diet or contexts.get("diet")
    results = []
    for node in graph:
        if not node.applies(signals, age, diet):
            continue
        item = node.reading
        topic = node.signal
        matched_dates = history.get("topic_dates", {}).get(topic, {}) if topic in historical else observations
        grouped_dates = {term: sorted(matched_dates[term]) for term in MATCHES.get(topic, ())
                         if matched_dates.get(term)}
        groups = [
            ReadingObservation(label=OBSERVATION_LABELS.get(term, term.replace("_", " ").capitalize()),
                               dates=dates)
            for term, dates in grouped_dates.items()
        ]
        days = sorted({day for group in groups for day in group.dates})
        results.append(item.model_copy(update={
            "matched_because": historical.get(topic) or READING_REASONS.get(topic),
            "observation_days": days,
            "observation_groups": groups,
            "observation_note": describe_observations(grouped_dates, ratings),
            "timing_note": (
                iron_timing(observations) if topic == "iron" and topic in active_signals and topic not in historical
                else "Dates show when you logged symptoms. They cannot establish a cause." if topic in historical
                else None
            ),
            "history_note": (
                history.get("baseline") if topic in {"cramps", "heavy", "iron", "irregular"}
                else f"You recorded sleep difficulties on {history['sleep_days']} days in the past 183 days."
                if topic == "sleep" and history.get("sleep_days") else None
            ),
        }))
    return results
