"""Opt-in in-app logging prompts with transactional weekly delivery limits."""

from datetime import date, timedelta
from sqlite3 import Connection
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import Field

from app.api import require_capture_user
from app.contracts import Contract, Event
from app.cycles import derive_cycles, derive_starts
from app.profiles import active_declarations
from app.storage import get_contexts, get_events, get_gap_resolutions

router = APIRouter(prefix="/api/users", tags=["Logging prompts"])


class PromptPreferences(Contract):
    enabled: bool = Field(default=False, strict=True)
    weekday: int = Field(default=0, ge=0, le=6, strict=True)
    weekly_cap: int = Field(default=2, ge=1, le=3, strict=True)


class LoggingPrompt(Contract):
    kind: Literal["period", "weekly", "monthly"]
    title: str
    reason: str
    href: str
    period_key: str
    window_start: date | None = None
    window_end: date | None = None


def preferences(connection: Connection, user_id: UUID) -> PromptPreferences:
    row = connection.execute("SELECT preferences_json FROM prompt_preferences WHERE user_id = ?",
                             (str(user_id),)).fetchone()
    return PromptPreferences.model_validate_json(row[0]) if row else PromptPreferences()


@router.get("/{user_id}/prompt-preferences")
def get_preferences(user_id: UUID, request: Request) -> PromptPreferences:
    with request.app.state.store.transaction() as connection:
        require_capture_user(connection, user_id, request.app.state.today())
        return preferences(connection, user_id)


@router.put("/{user_id}/prompt-preferences")
def set_preferences(user_id: UUID, body: PromptPreferences, request: Request) -> PromptPreferences:
    with request.app.state.store.transaction(write=True) as connection:
        require_capture_user(connection, user_id, request.app.state.today())
        connection.execute("""INSERT INTO prompt_preferences VALUES (?, ?)
            ON CONFLICT(user_id) DO UPDATE SET preferences_json = excluded.preferences_json""",
                           (str(user_id), body.model_dump_json()))
    return body


def _period_prompt(
    connection: Connection, user_id: UUID, events: list[Event], today: date, gap_threshold: int,
) -> LoggingPrompt | None:
    active = active_declarations(get_contexts(connection, user_id), today)
    if (active.get("medication") not in (["none"], ["copper_iud"])
            or active.get("period_status") != "menstruating"
            or active.get("pregnancy_status") != "not_pregnant"):
        return None

    starts = derive_starts(events)
    if not starts or starts[-1].date_uncertainty_days:
        return None
    resolved = {gap.interval for gap in get_gap_resolutions(connection, user_id)}
    cycles = derive_cycles(user_id, events, resolved, gap_threshold, starts=starts)
    if any(not cycle.eligible for cycle in cycles):
        return None

    exact_dates = {start.date for start in starts if not start.date_uncertainty_days}
    lengths = [
        cycle.length_days for cycle in cycles
        if cycle.start_date in exact_dates and cycle.next_start_date in exact_dates
    ][-6:]
    if len(lengths) < 3:
        return None
    last = starts[-1].date
    first_day = last + timedelta(days=min(lengths))
    last_day = last + timedelta(days=max(lengths))
    if not first_day <= today <= last_day:
        return None
    return LoggingPrompt(
        kind="period", title="Has a period started?", href="#/local/add/date", period_key=last.isoformat(),
        reason=(f"Your last {len(lengths)} exact, resolved intervals suggest a logging window of "
                f"{first_day.isoformat()} to {last_day.isoformat()}. "
                "This descriptive range is not a clinical or fertility forecast."),
        window_start=first_day, window_end=last_day,
    )


@router.post("/{user_id}/prompts/next")
def next_prompt(user_id: UUID, request: Request) -> LoggingPrompt | None:
    """Claim at most one card per kind/period; retries replay without consuming the cap."""
    state = request.app.state
    today = state.today()
    week_start = today - timedelta(days=today.weekday())
    with state.store.transaction(write=True) as connection:
        require_capture_user(connection, user_id, today)
        prefs = preferences(connection, user_id)
        if not prefs.enabled:
            return None
        events = get_events(connection, user_id)
        period = _period_prompt(connection, user_id, events, today, state.ingestion.gap_threshold)
        candidates = [period] if period else []
        checkins = [item for item in events if item.type == "checkin"]
        month_start = today.replace(day=1)
        reviewed_month = any(
            item.event_date >= month_start and item.payload_json.get("cadence") == "monthly" for item in checkins
        )
        if not reviewed_month:
            candidates.append(LoggingPrompt(
                kind="monthly", title="Take a look at your dates", href="#/local/checkin/monthly",
                reason=("An optional monthly review helps you confirm saved dates and resolve gaps. "
                        "It does not assess symptoms."),
                period_key=today.strftime("%Y-%m"),
            ))
        if today.weekday() >= prefs.weekday and not any(item.event_date >= week_start for item in checkins):
            candidates.append(LoggingPrompt(
                kind="weekly", title="A moment for a check-in?", href="#/local/checkin/weekly",
                reason="Your weekly check-in is available. Share only the observations you want to record.",
                period_key=week_start.isoformat(),
            ))

        receipts = connection.execute(
            "SELECT kind, period_key, shown_on, dismissed FROM prompt_receipts WHERE user_id = ?",
            (str(user_id),),
        )
        delivered = {(row["kind"], row["period_key"]): row for row in receipts}
        today_key = today.isoformat()
        for candidate in candidates:
            match = delivered.get((candidate.kind, candidate.period_key))
            if match and match["shown_on"] == today_key and not match["dismissed"]:
                return candidate
        this_week = sum(week_start.isoformat() <= row["shown_on"] <= today_key for row in delivered.values())
        if this_week >= prefs.weekly_cap:
            return None
        for candidate in candidates:
            if (candidate.kind, candidate.period_key) in delivered:
                continue
            connection.execute("INSERT INTO prompt_receipts (user_id, kind, period_key, shown_on) VALUES (?, ?, ?, ?)",
                               (str(user_id), candidate.kind, candidate.period_key, today_key))
            return candidate
    return None


class DismissPrompt(Contract):
    kind: Literal["period", "weekly", "monthly"]
    period_key: str = Field(min_length=1, max_length=20)


@router.post("/{user_id}/prompts/dismiss", status_code=204)
def dismiss_prompt(user_id: UUID, body: DismissPrompt, request: Request):
    with request.app.state.store.transaction(write=True) as connection:
        require_capture_user(connection, user_id, request.app.state.today())
        connection.execute("UPDATE prompt_receipts SET dismissed = 1 WHERE user_id = ? AND kind = ? AND period_key = ?",
                           (str(user_id), body.kind, body.period_key))
