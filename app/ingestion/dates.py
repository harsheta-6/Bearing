"""Rank date readings for review. Scores express parsing preference only."""

import calendar
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta

NUMERIC = re.compile(r"(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{4}|\d{2}))?")
MONTHS = {name: i for i, month in enumerate(
    "january february march april may june july august september october november december".split(), 1
) for name in (month, month[:3])}
MONTHS["sept"] = 9
for spellings in (
    "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre",
    "janvier février mars avril mai juin juillet août septembre octobre novembre décembre",
):
    MONTHS.update({name: number for number, name in enumerate(spellings.split(), 1)})

YESTERDAY = {"yesterday", "ayer", "hier"}
WEEKDAYS = "monday tuesday wednesday thursday friday saturday sunday".split()


@dataclass(frozen=True)
class Reading:
    day: date
    score: float = 1.0
    kind: str = "exact"
    uncertainty_days: int = 0


def infer_order(values):
    orders = set()
    for value in values:
        match = NUMERIC.fullmatch(value.strip())
        if match:
            a, b = int(match[1]), int(match[3])
            if 12 < a <= 31 and 1 <= b <= 12:
                orders.add("day_first")
            if 12 < b <= 31 and 1 <= a <= 12:
                orders.add("month_first")
    return orders.pop() if len(orders) == 1 else "auto"


def readings(value: str, anchor: date, order: str = "auto") -> list[Reading]:
    try:
        return _read(value.strip().casefold(), anchor, order)
    except (ValueError, OverflowError):
        return []


def _read(text, anchor, order):
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}.*", text):
        return [Reading(datetime.fromisoformat(text).date())]
    if match := re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", text):
        return _calendar(*map(int, match.groups()), anchor)
    if text in YESTERDAY:
        return [Reading(anchor - timedelta(days=1), 0.9, "relative")]
    if match := re.fullmatch(r"(\d{1,4}) (day|week)s? ago", text):
        delta = int(match[1]) * (7 if match[2] == "week" else 1)
        return [Reading(anchor - timedelta(days=delta), 0.9, "relative")]
    if text.startswith("last ") and text[5:] in WEEKDAYS:
        delta = (anchor.weekday() - WEEKDAYS.index(text[5:])) % 7 or 7
        return [Reading(anchor - timedelta(days=delta), 0.9, "relative")]
    if match := NUMERIC.fullmatch(text):
        a, b = int(match[1]), int(match[3])
        year = _year(match[4], anchor)
        if order == "month_first" or (order == "auto" and b > 12):
            a, b = b, a
        if 1 <= a <= 12 and 1 <= b <= 12 and a != b:
            return [Reading(_calendar(year, m, d, anchor)[0].day, score, "ambiguous")
                    for m, d, score in ((b, a, 0.6), (a, b, 0.4))]
        return _calendar(year, b, a, anchor)

    text = re.sub(r"(?<=\d)(st|nd|rd|th)\b", "", text)
    parts = re.sub(r"\b(?:of|de)\b", " ", text.replace(",", " ")).split()
    if len(parts) not in (2, 3):
        return []
    first, second = parts[:2]
    if first in MONTHS:
        first, second = second, first
    if second not in MONTHS:
        return []
    year = _year(parts[2] if len(parts) == 3 else None, anchor)
    month = MONTHS[second]
    if first in ("early", "mid", "end"):
        day = {"early": 5, "mid": 15, "end": 28}[first]
        center = _calendar(year, month, day, anchor)[0].day
        return [Reading(center, 0.7, "approximate", 5)]
    if not re.fullmatch(r"\d{1,2}", first):
        return []
    return _calendar(year, month, int(first), anchor)


def _year(raw, anchor):
    if raw is None:
        return None
    if not re.fullmatch(r"\d{2}|\d{4}", raw):
        raise ValueError
    if len(raw) == 4:
        return int(raw)
    return anchor.year + (int(raw) - anchor.year + 50) % 100 - 50


def _calendar(year, month, day, anchor):
    if not (1 <= month <= 12 and 1 <= day <= 31):
        return []
    if year is None:
        year = anchor.year - ((month, day) > (anchor.month, anchor.day))
        if month == 2 and day == 29:
            while year > 0 and not calendar.isleap(year):
                year -= 1
    end = calendar.monthrange(year, month)[1]
    if day > end:
        last = date(year, month, end)
        return [Reading(last, 0.4, "repair"),
                Reading(last + timedelta(days=day - end), 0.3, "repair")]
    return [Reading(date(year, month, day))]
