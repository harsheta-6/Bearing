"""Export deterministic, fictional inputs and Python results for the mobile core."""

import argparse
from dataclasses import asdict
from datetime import date, datetime, timezone
import json
from pathlib import Path
from uuid import UUID

from app.config import CONFIG_DIR, load_foundation_config
from app.contracts import Event, Source
from app.cycles import derive_cycles, derive_starts
from app.ingestion.dates import readings
from app.ingestion.flexible import prepare, text_rows
from app.ingestion.models import TextRequest
from app.intelligence.config import load_intelligence_config
from app.intelligence.local_reading import MATCHES, OBSERVATION_LABELS, READING_REASONS, reading_for_profile
from app.intelligence.reading_history import DIARY_SYMPTOMS, DIARY_WINDOW_DAYS, reading_history
from scripts.evaluate_note_extraction import ANCHOR, CASES, DOB, parse

TARGET = Path("packages/bearing-core/fixtures/python-reference.json")
CATALOG = Path("packages/bearing-core/src/catalog.ts")
PROFILE = UUID(int=1)


def observation(number, kind, day, **payload):
    return Event(
        id=UUID(int=number), user_id=PROFILE, type=kind, event_date=day,
        source=Source.LOGGED_LATE, quality_weight=1, payload_json=payload,
        recorded_at=datetime(2026, 12, 14, tzinfo=timezone.utc),
    )


def fixtures():
    dates = [
        ("10th December 2026", "auto"), ("03/04/2026", "day_first"),
        ("03/04/2026", "month_first"), ("mid December", "auto"),
        ("yesterday", "auto"), ("31 February 2026", "auto"),
        ("10 août 2026", "auto"), ("3 de febrero de 2026", "auto"),
    ]
    notes = []
    for case in CASES:
        fields, alternatives = parse(case.phrase)
        notes.append({
            "input": case.phrase,
            "language": case.language,
            "expected": {field: sorted(values) for field, values in fields.items()},
            "alternatives": sorted(alternatives),
        })
    proposals = []
    for phrase in ("28, 30, 29", "1 Aug, 29 Aug", "My period 4 days heavy, cramps bad",
                   "mid December", "2026-12-10: period started; heavy flow; I felt really tired"):
        rows = prepare(text_rows(TextRequest(text=phrase), ANCHOR), ANCHOR, DOB, [])
        proposals.append({
            "input": phrase,
            "expected": [
                {"event": row.events[0].model_dump(mode="json"), "hint": row.hint,
                 "alternatives": [event.model_dump(mode="json") for event in row.alternatives]}
                for row in rows
            ],
        })
    foundation = load_foundation_config()
    threshold = foundation["quality"]["gap_review"]["threshold_days"]
    graph = load_intelligence_config(CONFIG_DIR, foundation).reading_graph
    events = [
        observation(2, "period_start", "2026-09-01"),
        observation(3, "period_start", "2026-09-30"),
        observation(4, "period_start", "2026-12-10"),
        observation(5, "flow", "2026-12-10", level="heavy"),
        observation(6, "symptom", "2026-12-10", name="tiredness", severity=3),
    ]
    cycle_cases = []
    for resolved in (set(), {(date(2026, 9, 30), date(2026, 12, 10))}):
        cycle_cases.append({
            "events": [event.model_dump(mode="json") for event in events],
            "gap_threshold": threshold,
            "resolved": sorted(resolved),
            "expected_starts": [start.model_dump(mode="json") for start in derive_starts(events)],
            "expected_cycles": [
                cycle.model_dump(mode="json") for cycle in derive_cycles(PROFILE, events, resolved, threshold)
            ],
        })
    historical = [
        observation(10 + index, "period_start", day)
        for index, day in enumerate(("2026-07-01", "2026-07-31", "2026-08-30", "2026-09-29", "2026-10-29"))
    ]
    for index, day in enumerate(("2026-08-30", "2026-09-29")):
        historical.extend([
            observation(20 + index, "flow", day, level="heavy"),
            observation(22 + index, "symptom", day, name="tiredness", severity=3),
            observation(24 + index, "symptom", day, name="cramps", severity=4),
        ])
    diary = [
        observation(30, "period_start", "2026-09-15"),
        observation(31, "period_start", "2026-10-14"),
        observation(32, "period_start", "2026-11-13"),
        observation(33, "symptom", "2026-10-10", name="bloating", severity=3).model_copy(
            update={"source": Source.LOGGED_SAME_DAY}),
        observation(34, "symptom", "2026-11-09", name="mood_changes", severity=2).model_copy(
            update={"source": Source.LOGGED_SAME_DAY}),
    ]
    reading_cases = []
    for sample, age, diet, contexts in [
        (events, 16, "vegan", {}), (events, 34, "omnivore", {}), (events, 34, "vegan", {}),
        (historical, 42, "vegetarian", {}), (diary, 34, "vegan", {}),
        (diary, 34, "vegan", {"contraception": "hormonal"}),
        (events, 34, "vegan", {"contraception": "copper_iud"}),
    ]:
        history = reading_history(PROFILE, sample, ANCHOR, set(), threshold)
        results = reading_for_profile(graph, sample, ANCHOR, age, contexts, diet, False, history)
        reading_cases.append({
            "events": [event.model_dump(mode="json") for event in sample],
            "age": age, "diet": diet, "gap_threshold": threshold,
            "contexts": contexts,
            "expected": [
                item.model_dump(mode="json", include={
                    "id", "matched_because", "observation_days", "enabled", "history_note",
                    "observation_groups", "observation_note", "timing_note",
                })
                for item in results
            ],
        })
    return {
        "version": 1,
        "anchor": ANCHOR.isoformat(),
        "dates": [
            {"input": phrase, "order": order,
             "expected": [asdict(result) for result in readings(phrase, ANCHOR, order)]}
            for phrase, order in dates
        ],
        "notes": notes,
        "proposals": proposals,
        "cycles": cycle_cases,
        "reading": reading_cases,
    }


def encode(value):
    if isinstance(value, date):
        return value.isoformat()
    raise TypeError(f"Cannot encode {type(value).__name__}")


def catalog():
    graph = load_intelligence_config(CONFIG_DIR, load_foundation_config()).reading_graph
    ledger = json.loads((CONFIG_DIR / "claim_ledger.json").read_text(encoding="utf-8"))
    nodes = [{
        "reading": node.reading.model_dump(mode="json"),
        "signal": node.signal,
        "min_age": node.min_age,
        "max_age": node.max_age,
        "diets": node.diets,
        "source_ids": node.source_ids,
    } for node in graph]
    values = {
        "catalog": nodes, "matches": MATCHES, "reasons": READING_REASONS,
        "observationLabels": OBSERVATION_LABELS,
        "evidenceRegistry": ledger,
        "diarySymptoms": DIARY_SYMPTOMS, "diaryWindowDays": DIARY_WINDOW_DAYS,
    }
    return "// Generated by scripts.export_mobile_fixtures.\n" + "\n".join(
        f"export const {name} = {json.dumps(value, ensure_ascii=False, indent=2)};"
        for name, value in values.items()
    ) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    payload = json.dumps(fixtures(), indent=2, default=encode, ensure_ascii=False) + "\n"
    for target, content in ((TARGET, payload), (CATALOG, catalog())):
        if args.check:
            if target.read_text(encoding="utf-8") != content:
                raise SystemExit(f"{target} differs from the Python reference")
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8", newline="\n")
