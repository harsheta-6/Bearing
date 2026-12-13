"""Normalize supported event payloads and enforce capture dates."""

import re
from datetime import date

from app.contracts import Event
from app.ingestion.models import CandidateEvent

FLOW_LEVELS = {"none", "spotting", "light", "medium", "heavy", "very_heavy"}
FLOW_ALIASES = {
    **{level: level for level in FLOW_LEVELS},
    "no_flow": "none", "no_bleeding": "none", "spot": "spotting", "spotted": "spotting",
    "low": "light", "moderate": "medium", "normal": "medium", "high": "heavy",
    "n": "none", "s": "spotting", "l": "light", "lt": "light", "m": "medium",
    "med": "medium", "h": "heavy", "hvy": "heavy",
}
FLOW_SCALES = {
    "0-4": ("none", "spotting", "light", "medium", "heavy"),
    "0-3": ("none", "light", "medium", "heavy"),
}
IDENTIFIER = re.compile(r"[a-z][a-z0-9_]{0,59}")


def identifier(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", value.strip().casefold()).strip("_")


def flow_level(value: str, scale: str | None = None) -> str:
    value = value.strip()
    if scale and value in ("0", "1", "2", "3", "4"):
        levels = FLOW_SCALES[scale]
        if int(value) < len(levels):
            return levels[int(value)]
    level = FLOW_ALIASES.get(identifier(value))
    if level is None:
        raise ValueError("unknown flow level or value outside the selected scale")
    return level


def validate_candidate(
    event: CandidateEvent, dob: date, as_of: date, *, recalled: bool = False,
) -> CandidateEvent:
    if not dob <= event.event_date <= as_of:
        raise ValueError("event date precedes birth date or is after the preview date")
    payload = event.payload_json
    if recalled:
        _validate_recall(event, dob, as_of)
        return event
    if event.date_uncertainty_days:
        raise ValueError("use recall ingestion for uncertain dates")
    if event.type in {"period_start", "period_end"}:
        _require_keys(payload, set(), {"notes", "duration_days"})
        if "duration_days" in payload and (event.type != "period_start" or type(payload["duration_days"]) is not int
                                           or not 1 <= payload["duration_days"] <= 99):
            raise ValueError("invalid duration")
        if "notes" in payload:
            _validate_text(payload["notes"], "notes", 2000)
    elif event.type == "flow":
        _require_keys(payload, {"level"})
        value = payload["level"]
        if not isinstance(value, str):
            raise ValueError("flow level must be text")
        payload = {"level": flow_level(value)}
    elif event.type == "symptom":
        _require_keys(payload, {"name"}, {"severity"})
        name = payload["name"]
        if not isinstance(name, str) or not IDENTIFIER.fullmatch(identifier(name)):
            raise ValueError("symptom name must be an identifier of 1–60 characters")
        severity = payload.get("severity")
        if "severity" in payload and (type(severity) is not int or not 1 <= severity <= 5):
            raise ValueError("symptom severity must be an integer between 1 and 5")
        payload = payload | {"name": identifier(name)}
    elif event.type == "note":
        _require_keys(payload, {"text"}, {"undated", "month", "lengths"})
        _validate_text(payload["text"], "text", 1_000_000)
        if "undated" in payload and payload["undated"] is not True:
            raise ValueError("invalid note date marker")
        if "month" in payload:
            month = payload["month"]
            if not isinstance(month, str) or not re.fullmatch(r"\d{4}-\d{2}", month) or not (
                dob.strftime("%Y-%m") <= month <= as_of.strftime("%Y-%m") and 1 <= int(month[-2:]) <= 12
            ):
                raise ValueError("invalid note month")
        if "lengths" in payload:
            lengths = payload["lengths"]
            if not isinstance(lengths, list) or not all(type(n) is int and 0 < n <= 999 for n in lengths):
                raise ValueError("invalid lengths")
    elif event.type == "checkin":
        _require_keys(payload, {"answers"}, {"cadence", "module", "reviewed_dates"})
        answers = payload["answers"]
        if not isinstance(answers, dict) or answers.keys() - {
            "sleep", "energy", "stress", "activity", "sleep_hours",
        }:
            raise ValueError("answers must use sleep, sleep_hours, energy, stress or activity")
        if not answers and "cadence" not in payload:
            raise ValueError("check-in answers must not be empty")
        if "cadence" in payload and payload["cadence"] not in {"daily", "weekly", "monthly"}:
            raise ValueError("unknown check-in cadence")
        if "module" in payload and payload["module"] not in {"general", "changes", "teen", "cycles"}:
            raise ValueError("unknown check-in module")
        if "reviewed_dates" in payload and type(payload["reviewed_dates"]) is not bool:
            raise ValueError("reviewed_dates must be a boolean")
        for name, value in answers.items():
            if name == "sleep_hours":
                if type(value) not in {int, float} or not 0 <= value <= 24:
                    raise ValueError("sleep_hours must be a number between 0 and 24")
            elif type(value) is not int or not 1 <= value <= 5:
                raise ValueError("check-in ratings must be integers between 1 and 5")
    return event.model_copy(update={"payload_json": payload})


def event_identity(event: CandidateEvent | Event) -> tuple:
    if event.type == "note":
        return event.type, event.event_date, event.payload_json.get("text"), event.payload_json.get("month")
    discriminator = event.payload_json.get("name") if event.type == "symptom" else (
        event.payload_json.get("cadence") if event.type == "checkin" else None
    )
    return event.type, event.event_date, discriminator


def _validate_recall(event: CandidateEvent, dob: date, as_of: date) -> None:
    if event.type != "period_start":
        raise ValueError("recall only accepts period starts")
    payload = event.payload_json
    _require_keys(payload, {"earliest_date", "latest_date"}, {"notes"})
    try:
        bounds = [date.fromisoformat(payload[key]) for key in ("earliest_date", "latest_date")]
    except (TypeError, ValueError):
        raise ValueError("recall bounds must be ISO dates") from None
    earliest, latest = bounds
    if [bound.isoformat() for bound in bounds] != [payload["earliest_date"], payload["latest_date"]]:
        raise ValueError("recall bounds must use YYYY-MM-DD")
    if not dob <= earliest <= event.event_date <= latest <= as_of:
        raise ValueError("recall bounds must contain the event date and lie between birth and preview dates")
    uncertainty = max((event.event_date - earliest).days, (latest - event.event_date).days)
    if event.date_uncertainty_days != uncertainty:
        raise ValueError("date uncertainty must equal the larger distance to a recall bound")
    if "notes" in payload:
        _validate_text(payload["notes"], "notes", 2000)


def _require_keys(payload: dict, required: set, optional: set | None = None) -> None:
    if required - payload.keys() or payload.keys() - (required | (optional or set())):
        expected = ", ".join(sorted(required | (optional or set()))) or "no fields"
        raise ValueError(f"invalid event payload, expected {expected}")


def _validate_text(value, name: str, limit: int) -> None:
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(f"{name} must contain 1–{limit} characters")
