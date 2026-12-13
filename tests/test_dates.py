from datetime import date

import pytest

from app.ingestion.dates import infer_order, readings
from app.ingestion.models import CsvPreviewRequest
from app.ingestion.parsing import parse_csv

TODAY = date(2026, 6, 16)


@pytest.mark.parametrize("value, expected", [
    ("3 Mar", "03-03"), ("3rd March 2026", "03-03"), ("03-03-26", "03-03"),
    ("Jan 1", "01-01"), ("last Tuesday", "06-09"), ("2 weeks ago", "06-02"),
    ("yesterday", "06-15"), ("early April", "04-05"), ("mid March", "03-15"),
    ("end of May", "05-28"),
])
def test_readings(value, expected):
    result = readings(value, TODAY)[0]
    assert str(result.day) == "2026-" + expected
    assert result.uncertainty_days == (5 if result.kind == "approximate" else 0)


def test_alternatives():
    assert [str(r.day) for r in readings("31 Feb 2026", TODAY)] == ["2026-02-28", "2026-03-03"]
    assert [r.day.month for r in readings("03/04", TODAY, "month_first")] == [3, 4]
    assert readings("31 Dec", TODAY)[0].day.year == 2025
    assert infer_order(["13/04", "01/19"]) == "auto"
    for text in ["around Diwali", "after exams", "", "00/00", "9999 weeks ago!", "2026-99-00"]:
        assert readings(text, TODAY) == []


def test_preview_preserves_uncertainty():
    request = CsvPreviewRequest(filename="dates.csv", text="date\n03/04\n13/04\n2 weeks ago\nmid March\n31 Feb")
    rows = parse_csv(request, TODAY).rows
    assert [row.events[0].event_date for row in rows[:3]] == [
        date(2026, 4, 3), date(2026, 4, 13), date(2026, 6, 2)
    ]
    assert all(not row.events and row.issues for row in rows[3:])
