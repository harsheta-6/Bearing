"""Connect local observations to authored, source-linked education."""

from app.intelligence.library import observed_days, select, topics_from_observations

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
}


def reading_for_profile(entries, events, today, age, contexts, diet, pause):
    observations = observed_days(events, today)
    # A generic pain entry alone doesn't identify period pain.
    flow_days = {event.event_date for event in events
                 if event.type == "flow" and event.payload_json["level"] not in {"none", "spotting"}}
    menstrual_pain = observations.get("pain", set()) & flow_days
    if menstrual_pain:
        observations["cramps"].update(menstrual_pain)
    observations.pop("pain", None)
    signals = topics_from_observations(observations, age, "pcos" in contexts.get("condition", []))
    if pause:
        signals.add("care")
    selected = select(entries, signals, age, diet or contexts.get("diet"))
    results = []
    for item in selected:
        topic = next((tag for tag in item.symptom_triggers if tag in signals), None)
        days = sorted({day for term in MATCHES.get(topic, ()) for day in observations.get(term, ())})
        results.append(item.model_copy(update={
            "matched_because": READING_REASONS.get(topic),
            "observation_days": days,
        }))
    return results
