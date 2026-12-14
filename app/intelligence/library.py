"""Source-linked educational material, independent of stage estimation."""

import re
from collections import defaultdict
from datetime import date, timedelta
from typing import Literal

from pydantic import Field, HttpUrl, model_validator

from app.contracts import Contract, KnowledgeBaseEntry


class Myth(Contract):
    question: str
    answer: str
    strength: Literal["Some evidence", "Common advice", "Strong"]
    url: HttpUrl
    additional: HttpUrl | None = None
    links: list[str]
    checked_at: date


class Evidence(Contract):
    title: str = Field(min_length=1)
    kind: Literal["Systematic review", "Clinical guideline", "Official guidance", "Nutrition fact sheet"]
    section: str = Field(min_length=1)
    finding: str = Field(min_length=1)
    limitation: str = Field(min_length=1)


class ReadingObservation(Contract):
    label: str
    dates: list[date]


class Reading(KnowledgeBaseEntry):
    history_note: str | None = None
    observation_note: str | None = None
    additional_source: HttpUrl | None = None
    matched_because: str | None = None
    evidence: Evidence | None = None
    observation_days: list[date] = Field(default_factory=list)
    observation_groups: list[ReadingObservation] = Field(default_factory=list)
    timing_note: str | None = None
    source_status: Literal["source_checked", "clinician_approved"]
    checked_at: date
    reviewer: str | None = None
    reviewed_at: date | None = None
    myths: list[Myth] = Field(default_factory=list)

    @model_validator(mode="after")
    def verify(self):
        approved = self.source_status == "clinician_approved"
        if approved != (self.review_status == "reviewed") or self.enabled:
            raise ValueError("Library review state mismatch")
        if approved and (not (self.reviewer or "").strip() or not self.reviewed_at
                         or self.reviewed_at < self.checked_at):
            raise ValueError("Qualified review requires a reviewer and date")
        if not all(s.strip() for s in [self.title, self.body, self.rationale, *self.cautions]):
            raise ValueError("Incomplete entry")
        if re.search(r"\b(calories?|kcal|weight loss|fasting|skip meals|\d+\s*(mg|mcg|iu))\b",
                     " ".join([self.title, self.body, self.rationale]), re.I):
            raise ValueError("Unsupported target, restriction or dose")
        if not self.cautions or HttpUrl(self.source_citation).scheme != "https":
            raise ValueError("A caution and secure source are required")
        return self


GROUPS = {
    "teen": (13, 17, ["adolescent"]),
    "adult": (18, None, ["reproductive"]),
    "mid": (40, None, ["perimenopause"]),
    "all": (13, None, ["adolescent", "reproductive", "perimenopause"]),
}
CAUTIONS = {
    "food": "Adapt ingredients for allergies and any dietary needs discussed with your clinician.",
    "movement": "Adapt to your abilities. Stop if you feel unwell or pain increases.",
    "watch": "Speak with a clinician about symptoms that persist, worsen or interrupt daily life.",
}


def load_library(data: dict) -> list[Reading]:
    myths = [Myth.model_validate(row) for row in data["myths"]]
    entries = []
    for raw in data["entries"]:
        row = raw.copy()
        status = row.pop("review_status")
        if status == "draft":
            continue
        source = data["sources"].get(row.pop("source", ""))
        if not source:
            raise ValueError("Missing library source")
        if "additional_source" in row:
            row["additional_source"] = data["sources"][row["additional_source"]]
        low, high, stages = GROUPS[row.pop("group")]
        trigger = row.pop("trigger")
        diets = row.pop("diets", ["omnivore", "vegetarian", "vegan"])
        caution = CAUTIONS[row["category"]]
        if row["id"] in {"adult_heat", "cramp_help"}:
            caution = "Avoid hot surfaces and direct skin contact. " + caution
        if low < 18:
            caution += " A trusted adult can help you get support."
        entries.append(Reading(
            **row, source_status=status, source_citation=source,
            review_status="reviewed" if status == "clinician_approved" else "pending",
            min_age=low, max_age=high, adolescent_safe=low == 13, stage_tags=stages,
            symptom_triggers=[] if trigger == "-" else [trigger],
            dietary_tags=diets if row["category"] == "food" else [], cautions=[caution],
            myths=[m for m in myths if row["id"] in m.links],
        ))
    ids = {entry.id for entry in entries}
    if len(ids) != len(entries) or any(not ids.intersection(m.links) for m in myths):
        raise ValueError("Duplicate entry or detached myth")
    return entries


def observed_days(events, today) -> dict[str, set[date]]:
    observations = defaultdict(set)
    for event in events:
        if not today - timedelta(days=27) <= event.event_date <= today:
            continue
        payload = event.payload_json
        if event.type == "flow" and payload["level"] in {"heavy", "very_heavy"}:
            observations["heavy"].add(event.event_date)
        elif event.type == "symptom":
            observations[payload["name"]].add(event.event_date)
        elif event.type == "checkin":
            answers = payload["answers"]
            if answers.get("stress", 0) >= 4:
                observations["stress"].add(event.event_date)
            if answers.get("sleep", 5) <= 2:
                observations["poor_sleep"].add(event.event_date)
            if answers.get("energy", 5) <= 2:
                observations["fatigue"].add(event.event_date)
    return observations


def topics(events, today, age, pcos=False):
    return topics_from_observations(observed_days(events, today), age, pcos)


def topics_from_observations(observations, age, pcos=False):
    signals = set(observations)
    if signals & {"tiredness", "fatigue", "dizziness"}:
        signals.add("fatigue")
        if "heavy" in signals:
            signals.add("iron")
    if signals & {"pain", "cramps"}:
        signals.add("cramps")
    if signals & {"low_mood", "mood_changes", "high_stress"}:
        signals.add("stress")
    if signals & {"poor_sleep", "sleep_disruption", "stress"}:
        signals.add("sleep")
    if signals & {"night_sweats", "hot_flashes", "hot_flushes"}:
        signals.add("sweats")
    if signals & {"irregular_cycles", "irregular_periods", "missed_three_periods"}:
        signals.add("irregular")
    if pcos:
        signals.add("pcos")
    if age >= 40:
        signals.add("bone")
    if "heavy_training" in signals:
        signals.add("training")
    if signals & {"missed_three_periods", "no_period_three_months"} and signals & {"heavy_training", "restricted_eating"}:
        signals.add("care")
    return signals


def select(entries, signals, age, diet=None, stage=None):
    if "care" in signals:
        return [item for item in entries if item.id == "care" and item.min_age <= age
                and (age >= 18 or item.adolescent_safe)]
    priority = ["iron", "cramps", "sweats", "pcos", "heavy", "stress", "sleep", "bone", "fatigue", "training"]
    matches = []
    for item in entries:
        if age < item.min_age or (item.max_age and age > item.max_age) or (age < 18 and not item.adolescent_safe):
            continue
        if stage and stage not in item.stage_tags and not ("bone" in item.symptom_triggers and age >= 40):
            continue
        if item.dietary_tags and (diet or "vegan") not in item.dietary_tags:
            continue
        if item.symptom_triggers and not signals.intersection(item.symptom_triggers):
            continue
        matches.append(item)

    def rank(item):
        tag = next(iter(item.symptom_triggers), "")
        return (priority.index(tag) if tag in priority else len(priority),
                item.id not in {"gentle_period_movement", "regular_strength", "cool_room"},
                len(item.stage_tags))

    return sorted(matches, key=rank)
