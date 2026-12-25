"""Evaluate the shipped note parser using fictional phrases."""

import json
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from statistics import median
from time import perf_counter
from tracemalloc import get_traced_memory, start, stop

from app.ingestion.flexible import prepare, text_rows
from app.ingestion.models import TextRequest

ANCHOR = date(2026, 12, 14)
DOB = date(2000, 1, 1)
FIELDS = ("date", "flow", "symptom", "severity", "sleep", "energy")


@dataclass(frozen=True)
class Case:
    language: str
    phrase: str
    expected: dict[str, str]
    category: str = "extraction"


CASES = (
    Case("en", "2026-12-01: period started", {"date": "2026-12-01"}),
    Case("en", "2026-12-02: heavy bleeding", {"date": "2026-12-02", "flow": "heavy"}),
    Case("en", "yesterday: cramps 3/5", {"date": "2026-12-13", "symptom": "cramps", "severity": "3"}),
    Case("en", "10th December 2026: I felt really tired", {"date": "2026-12-10", "symptom": "tiredness"}),
    Case("en", "2026-12-05: slept 6.5 hours", {"date": "2026-12-05", "sleep": "6.5"}),
    Case("en", "2026-12-06: energy 2/5", {"date": "2026-12-06", "energy": "2"}),
    Case("en", "2026-12-07: not heavy bleeding", {}, "negation"),
    Case("en", "yesterday: no cramps", {}, "negation"),
    Case("en", "2026-12-07: without fatigue", {}, "negation"),
    Case("en", "cramps and felt exhausted", {}, "missing"),
    Case("en", "03/04/2026: period started", {}, "ambiguous"),
    Case("es", "3 de febrero de 2026: empezó mi período", {"date": "2026-02-03"}),
    Case("es", "4 de febrero de 2026: sangrado abundante", {"date": "2026-02-04", "flow": "heavy"}),
    Case("es", "5 de febrero de 2026: dolor de cabeza", {"date": "2026-02-05", "symptom": "headache"}),
    Case("es", "5 de febrero de 2026: sin dolor de cabeza", {}, "negation"),
    Case("es", "hoy estuve bien", {}, "missing"),
    Case("fr", "10 août 2026: mes règles ont commencé", {"date": "2026-08-10"}),
    Case("fr", "11 août 2026: saignement abondant", {"date": "2026-08-11", "flow": "heavy"}),
    Case("fr", "12 août 2026: crampes", {"date": "2026-08-12", "symptom": "cramps"}),
    Case("fr", "12 août 2026: pas de crampes", {}, "negation"),
    Case("fr", "fatigue sans date", {}, "missing"),
)


def parse(phrase):
    data = TextRequest(text=phrase)
    rows = prepare(text_rows(data, ANCHOR), ANCHOR, DOB, [])
    fields = defaultdict(set)
    alternatives = set()
    for row in rows:
        for choice in row.alternatives:
            alternatives.add(choice.event_date.isoformat())
        for event in row.events:
            if event.type == "note":
                continue
            payload = event.payload_json
            fields["date"].add(event.event_date.isoformat())
            for field, value in (
                ("flow", payload.get("level")), ("symptom", payload.get("name")),
                ("severity", payload.get("severity")), ("sleep", payload.get("answers", {}).get("sleep_hours")),
                ("energy", payload.get("answers", {}).get("energy")),
            ):
                if value is not None:
                    fields[field].add(f"{value:g}" if isinstance(value, float) else str(value))
    return fields, alternatives


def evaluate(parser=parse):
    counts = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
    checks = defaultdict(lambda: [0, 0])
    timings = []
    start()
    try:
        for case in CASES:
            before = perf_counter()
            actual, alternatives = parser(case.phrase)
            timings.append((perf_counter() - before) * 1000)
            if case.category != "extraction":
                valid = ({*actual.get("date", ()), *alternatives} == {"2026-03-04", "2026-04-03"}
                         and bool(alternatives)) if case.category == "ambiguous" else not actual
                checks[case.category][0] += int(valid)
                checks[case.category][1] += 1
                continue
            for field in FIELDS:
                predicted = actual.get(field, set())
                expected = {case.expected[field]} if field in case.expected else set()
                for group in ("all", case.language):
                    counts[group][field][0] += len(predicted & expected)
                    counts[group][field][1] += len(predicted - expected)
                    counts[group][field][2] += len(expected - predicted)
        peak = get_traced_memory()[1]
    finally:
        stop()
    return {
        "fictional_cases": len(CASES),
        "field_f1": {
            language: {
                field: round(2 * tp / (2 * tp + fp + fn), 3) if tp or fp or fn else None
                for field, (tp, fp, fn) in fields.items()
            }
            for language, fields in counts.items()
        },
        "checks_passed_total": dict(checks),
        "median_ms": round(median(timings), 2),
        "max_ms": round(max(timings), 2),
        "peak_python_allocated_bytes": peak,
    }


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
