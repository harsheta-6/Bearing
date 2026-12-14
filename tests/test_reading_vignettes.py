"""Fictional combinations that check selection and review boundaries."""

from datetime import date, timedelta
from types import SimpleNamespace

import pytest

from app.config import CONFIG_DIR, load_foundation_config
from app.intelligence.config import load_intelligence_config
from app.intelligence.local_reading import reading_for_profile


TODAY = date(2026, 12, 14)


@pytest.fixture(scope="module")
def graph():
    return load_intelligence_config(CONFIG_DIR, load_foundation_config(CONFIG_DIR)).reading_graph


@pytest.mark.parametrize("age", [13, 17, 18, 40, 52])
@pytest.mark.parametrize("diet", ["vegan", "vegetarian", "omnivore"])
@pytest.mark.parametrize("scenario", [
    "empty", "heavy", "iron", "cramps", "pain", "sleep", "pcos", "pause", "old", "future",
])
def test_fictional_reading_vignette(graph, age, diet, scenario):
    def event(kind, days_ago, **payload):
        return SimpleNamespace(type=kind, event_date=TODAY - timedelta(days=days_ago), payload_json=payload)

    events = {
        "heavy": [event("flow", 2, level="heavy")],
        "iron": [event("flow", 2, level="heavy"), event("symptom", 2, name="fatigue")],
        "cramps": [event("symptom", 2, name="cramps")],
        "pain": [event("symptom", 2, name="pain")],
        "sleep": [event("symptom", 2, name="poor_sleep")],
        "old": [event("flow", 28, level="heavy")],
        "future": [event("flow", -1, level="heavy")],
    }.get(scenario, [])
    context = {"diet": diet, "condition": ["pcos"] if scenario == "pcos" else []}
    cards = reading_for_profile(graph, events, TODAY, age, context, None, scenario == "pause")
    ids = {card.id for card in cards}
    assert (ids == {"care"}) == (scenario == "pause")
    assert ("iron_pair" in ids) == (scenario == "iron")
    assert ("iron_food" in ids) == (scenario in {"heavy", "iron"})
    assert ("heavy_help" in ids) == (scenario == "iron")
    assert ("gentle_period_movement" in ids) == (scenario == "cramps")
    assert ("sleep_routine" in ids) == (scenario == "sleep")
    assert ("pcos_plate" in ids) == (scenario == "pcos" and age >= 18)
    for card in cards:
        assert str(card.source_citation).startswith("https://") and not card.enabled
        assert not card.dietary_tags or diet in card.dietary_tags
        assert age >= 18 or card.adolescent_safe
        assert all(TODAY - timedelta(days=27) <= day <= TODAY for day in card.observation_days)
