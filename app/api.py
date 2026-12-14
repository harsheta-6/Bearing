import json
from datetime import UTC, date, datetime, timedelta
from sqlite3 import Connection
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response

from app.contracts import Event, ImportBatch, Source, User
from app.cycles import derive_cycles, derive_starts
from app.ingestion.flexible import prepare, text_rows
from app.ingestion.dates import Reading, readings
from app.ingestion.models import (
    CandidateEvent, Confirmation, ConfirmationRequest, CsvPreviewRequest, CycleView,
    GapResolutionRequest, OnboardingRequest, Preview, Profile, RecallRequest, TextRequest, Timeline,
)
from app.ingestion.parsing import CsvInput, CsvMappingRequired, ParsedRow, _decode, parse_csv, parse_text
from app.ingestion.quality import make_event
from app.ingestion.validation import event_identity, validate_candidate
from app.ingestion.workflows import recall_rows
from app.profiles import active_declarations, current_profile, onboarding_profile
from app.storage import (
    get_batches, get_contexts, get_events, get_gap_resolutions, get_user, save_context, save_events,
    save_user,
)

router = APIRouter(prefix="/api/users")


@router.post("", status_code=201, tags=["Profiles"])
def onboard(body: OnboardingRequest, request: Request, response: Response) -> Profile:
    """Create a consented local profile and return its declared capture scope."""
    state = request.app.state
    today = state.today()
    try:
        profile = onboarding_profile(body, today)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None
    if profile.user is None:
        response.status_code = 200
        return profile
    with state.store.transaction(write=True) as connection:
        save_user(connection, profile.user)
        for context in profile.contexts:
            save_context(connection, context)
        if body.last_period_start and profile.scope_status == "eligible":
            event = CandidateEvent(type="period_start", event_date=body.last_period_start)
            save_events(connection, [logged_event(event, profile.user, state.ingestion.weights, today)])
    return profile


@router.get("/{user_id}", tags=["Profiles"])
def profile(user_id: UUID, request: Request) -> Profile:
    state = request.app.state
    with state.store.transaction() as connection:
        user = require_user(connection, user_id)
        return current_profile(user, get_contexts(connection, user_id), state.today())


@router.patch("/{user_id}/profile", tags=["Profiles"])
def complete_profile(user_id: UUID, body: OnboardingRequest, request: Request) -> Profile:
    state = request.app.state
    today = state.today()
    with state.store.transaction(write=True) as connection:
        user = require_user(connection, user_id)
        if body.dob != user.dob or not body.consent:
            raise HTTPException(422, "Use the birth date and consent already saved for this profile.")
        try:
            proposed = onboarding_profile(body, today)
        except ValueError as error:
            raise HTTPException(422, str(error)) from None
        active = active_declarations(get_contexts(connection, user_id), today)
        for context in proposed.contexts:
            if active.get(context.kind) not in (None, [], ["unknown"], "unknown"):
                continue
            params = (str(user_id), context.kind, today.isoformat())
            connection.execute("DELETE FROM user_context WHERE user_id=? AND kind=? AND valid_from=?", params)
            connection.execute(
                """UPDATE user_context SET valid_to=?
                   WHERE user_id=? AND kind=? AND valid_from<? AND (valid_to IS NULL OR valid_to>=?)""",
                ((today - timedelta(days=1)).isoformat(), *params, today.isoformat()),
            )
            save_context(connection, context.model_copy(update={"user_id": user_id, "source": "profile_update"}))
        updated = current_profile(user, get_contexts(connection, user_id), today)
        if body.last_period_start and updated.scope_status == "eligible":
            events = get_events(connection, user_id)
            if body.last_period_start not in {start.date for start in derive_starts(events)}:
                candidate = CandidateEvent(type="period_start", event_date=body.last_period_start)
                save_events(connection, [logged_event(candidate, user, state.ingestion.weights, today)])
        return updated


@router.post("/{user_id}/imports/csv/preview", tags=["Ingestion"])
def preview_csv(user_id: UUID, body: CsvPreviewRequest, request: Request) -> Preview:
    """Inspect CSV mapping, proposed events and row issues before confirmation."""
    state = request.app.state
    today = state.today()
    as_of = body.as_of_date or today
    if as_of > today:
        raise HTTPException(status_code=422, detail="as_of_date must not be in the future")
    with state.store.transaction() as connection:
        user = require_capture_user(connection, user_id, today)
        try:
            parsed = parse_csv(body, as_of)
        except CsvMappingRequired as error:
            raise HTTPException(status_code=422, detail={
                "guesses": error.guesses,
                "code": "csv_date_mapping_required", "headers": error.headers,
                "message": str(error),
            }) from None
        except ValueError as error:
            if not body.regional_order or "5000" in str(error):
                raise HTTPException(status_code=422, detail=str(error)) from None
            try:
                raw, encoding = _decode(body)
            except ValueError:
                raise HTTPException(422, str(error)) from None
            lines = raw.splitlines()
            rows = [ParsedRow(i, raw=line) for i, line in enumerate(lines, 1)] if len(lines) <= 5000 else [ParsedRow(1, raw=raw)]
            parsed = CsvInput(rows, body.filename, "starts", encoding, ",", [], {})
        if body.regional_order:
            parsed.rows = prepare(parsed.rows, as_of, user.dob, get_events(connection, user_id))
        return state.ingestion.preview(
            connection, user, as_of, Source.IMPORTED, parsed.rows, csv_input=parsed,
        )


@router.post("/{user_id}/date-readings", tags=["Ingestion"])
def date_readings(user_id: UUID, body: TextRequest, request: Request) -> list[Reading]:
    """Suggest dates for manual entry without creating observations."""
    state = request.app.state
    today = state.today()
    with state.store.transaction() as connection:
        require_capture_user(connection, user_id, today)
    return readings(body.text, today, body.date_order)


@router.post("/{user_id}/imports/text/preview", tags=["Ingestion"])
def preview_text(user_id: UUID, body: TextRequest, request: Request) -> Preview:
    """Preview notes with calendar or relative dates and semicolon-separated clauses."""
    state = request.app.state
    today = state.today()
    with state.store.transaction() as connection:
        user = require_capture_user(connection, user_id, today)
        if body.regional_order:
            rows = prepare(text_rows(body, today), today, user.dob, get_events(connection, user_id))
        else:
            rows = parse_text(body.text, today, body.date_order)
        if not rows and not body.regional_order:
            raise HTTPException(status_code=422, detail="text needs at least one clause")
        return state.ingestion.preview(connection, user, today, Source.EXTRACTED_TEXT, rows)


@router.post("/{user_id}/imports/recall/preview", tags=["Ingestion"])
def preview_recall(user_id: UUID, body: RecallRequest, request: Request) -> Preview:
    """Preview one recalled period start with its earliest and latest plausible dates."""
    state = request.app.state
    today = state.today()
    with state.store.transaction() as connection:
        user = require_capture_user(connection, user_id, today)
        if not user.dob <= body.earliest_date <= body.latest_date <= today:
            raise HTTPException(status_code=422, detail="recall bounds must be between birth date and today")
        return state.ingestion.preview(connection, user, today, Source.RECALLED, recall_rows(body))


@router.post("/{user_id}/imports/confirm", tags=["Ingestion"])
def confirm(user_id: UUID, body: ConfirmationRequest, request: Request) -> Confirmation:
    """Save accepted proposals with optional replacements or omissions keyed by proposal ID."""
    state = request.app.state
    today = state.today()
    with state.store.transaction(write=True) as connection:
        user = require_capture_user(connection, user_id, today)
        result = state.ingestion.confirm(connection, user, body, today)
    state.ingestion.discard_confirmed(body.preview_id)
    return result


@router.get("/{user_id}/imports", tags=["Ingestion"])
def imports(user_id: UUID, request: Request) -> list[ImportBatch]:
    with request.app.state.store.transaction() as connection:
        require_user(connection, user_id)
        return get_batches(connection, user_id)


@router.get("/{user_id}/timeline", tags=["Timeline"])
def timeline(user_id: UUID, request: Request, history: bool = False) -> Timeline:
    """Read active observations and grouped starts. Use history to include superseded observations."""
    with request.app.state.store.transaction() as connection:
        require_user(connection, user_id)
        active = get_events(connection, user_id)
        events = get_events(connection, user_id, history=True) if history else active
        return Timeline(events=events, starts=derive_starts(active))


@router.post("/{user_id}/events", status_code=201, tags=["Timeline"])
def log_event(user_id: UUID, body: CandidateEvent, request: Request) -> Event:
    state = request.app.state
    today = state.today()
    with state.store.transaction(write=True) as connection:
        user = require_capture_user(connection, user_id, today)
        candidate = validate_observation(body, user, today)
        event = logged_event(candidate, user, state.ingestion.weights, today)
        matches = [existing for existing in get_events(connection, user_id)
                   if event_identity(existing) == event_identity(candidate)
                   and existing.source in {Source.LOGGED_LATE, Source.LOGGED_SAME_DAY}]
        if matches:
            if matches[0].payload_json == event.payload_json:
                return matches[0]
            raise HTTPException(status_code=409, detail="observation already exists; use a correction")
        save_events(connection, [event])
        return event


@router.post("/{user_id}/events/{event_id}/corrections", status_code=201, tags=["Timeline"])
def correct_event(user_id: UUID, event_id: UUID, body: CandidateEvent, request: Request) -> Event:
    """Append a validated replacement for one active observation."""
    state = request.app.state
    today = state.today()
    with state.store.transaction(write=True) as connection:
        user = require_capture_user(connection, user_id, today)
        history = get_events(connection, user_id, history=True)
        original = next((event for event in history if event.id == event_id), None)
        if connection.execute("SELECT 1 FROM undone_events WHERE event_id=?", (str(event_id),)).fetchone():
            raise HTTPException(409, "Observation was undone.")
        if original is None:
            raise HTTPException(status_code=404, detail="unknown event")
        superseded = {event.supersedes_id for event in history}
        superseded.update(UUID(row[0]) for row in connection.execute(
            "SELECT event_id FROM undone_events JOIN events ON events.id=event_id WHERE user_id=?", (str(user_id),)))
        if event_id in superseded:
            raise HTTPException(status_code=409, detail="event has already been superseded")
        candidate = validate_observation(body, user, today, recalled=original.source == Source.RECALLED)
        equivalent_sources = {original.source}
        if original.source in {Source.LOGGED_SAME_DAY, Source.LOGGED_LATE}:
            equivalent_sources = {Source.LOGGED_SAME_DAY, Source.LOGGED_LATE}
        if any(
            event.id != event_id and event.id not in superseded and event.source in equivalent_sources
            and event_identity(event) == event_identity(candidate) for event in history
        ):
            raise HTTPException(status_code=409, detail="correction conflicts with an active same-source observation")
        corrected = make_event(
            candidate, user_id, original.source, original.quality_weight, batch_id=original.batch_id,
            supersedes_id=event_id,
        )
        save_events(connection, [corrected])
        return corrected


@router.get("/{user_id}/cycles", tags=["Cycles"])
def cycles(user_id: UUID, request: Request) -> list[CycleView]:
    state = request.app.state
    with state.store.transaction() as connection:
        require_user(connection, user_id)
        return _cycles(connection, user_id, state.ingestion.gap_threshold)


@router.post("/{user_id}/cycles/{cycle_id}/resolve", tags=["Cycles"])
def resolve_gap(
    user_id: UUID, cycle_id: UUID, body: GapResolutionRequest, request: Request,
) -> list[CycleView]:
    """Confirm no intervening period or enter one missing start, then return rebuilt cycles."""
    state = request.app.state
    today = state.today()
    gap_threshold = state.ingestion.gap_threshold
    with state.store.transaction(write=True) as connection:
        user = require_capture_user(connection, user_id, today)
        interval = next((cycle for cycle in _cycles(connection, user_id, gap_threshold)
                         if cycle.id == cycle_id), None)
        if interval is None:
            raise HTTPException(status_code=404, detail="unknown current cycle")
        if interval.length_days <= gap_threshold:
            raise HTTPException(status_code=409, detail="cycle does not require gap review")
        if body.missing_start_date is not None:
            if not interval.start_date < body.missing_start_date < interval.next_start_date:
                raise HTTPException(status_code=422, detail="missing start must fall strictly inside the interval")
            candidate = validate_observation(
                CandidateEvent(type="period_start", event_date=body.missing_start_date), user, today,
            )
            save_events(connection, [logged_event(candidate, user, state.ingestion.weights, today)])
        elif body.resolution == "unknown":
            if interval.eligible:
                raise HTTPException(409, "This gap is already confirmed.")
            connection.execute(
                "INSERT OR IGNORE INTO unknown_gaps VALUES (?, ?, ?, ?)",
                (str(user_id), interval.start_date.isoformat(), interval.next_start_date.isoformat(),
                 datetime.now(UTC).isoformat()),
            )
        else:
            connection.execute(
                "DELETE FROM unknown_gaps WHERE user_id=? AND start_date=? AND next_start_date=?",
                (str(user_id), interval.start_date.isoformat(), interval.next_start_date.isoformat()),
            )
            connection.execute(
                """INSERT INTO gap_resolutions (user_id, start_date, next_start_date, recorded_at)
                   VALUES (?, ?, ?, ?) ON CONFLICT (user_id, start_date, next_start_date) DO NOTHING""",
                (str(user_id), interval.start_date.isoformat(), interval.next_start_date.isoformat(),
                 datetime.now(UTC).isoformat()),
            )
        return _cycles(connection, user_id, gap_threshold)


def _cycles(connection: Connection, user_id: UUID, gap_threshold: int) -> list[CycleView]:
    resolved = {row.interval for row in get_gap_resolutions(connection, user_id)}
    unknown = {tuple(row) for row in connection.execute(
        "SELECT start_date, next_start_date FROM unknown_gaps WHERE user_id=?", (str(user_id),))}
    cycles = derive_cycles(user_id, get_events(connection, user_id), resolved, gap_threshold)
    for cycle in cycles:
        if (cycle.start_date.isoformat(), cycle.next_start_date.isoformat()) in unknown:
            cycle.answered_unknown = True
    return cycles


def require_user(connection: Connection, user_id: UUID) -> User:
    user = get_user(connection, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="unknown profile")
    return user


def require_capture_user(connection: Connection, user_id: UUID, today: date) -> User:
    user = require_user(connection, user_id)
    profile = current_profile(user, get_contexts(connection, user_id), today)
    if profile.scope_status != "eligible":
        raise HTTPException(status_code=403, detail={
            "message": "this capture workflow is out of scope for the declared profile",
            "scope_reasons": profile.scope_reasons,
        })
    return user


def validate_observation(candidate: CandidateEvent, user: User, today: date, *, recalled=False) -> CandidateEvent:
    try:
        return validate_candidate(candidate, user.dob, today, recalled=recalled)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None


def logged_event(candidate: CandidateEvent, user: User, weights: dict, today: date) -> Event:
    source = Source.LOGGED_SAME_DAY if candidate.event_date == today else Source.LOGGED_LATE
    return make_event(candidate, user.id, source, weights[source])


@router.post("/{user_id}/imports/{preview_id}/undo", tags=["Ingestion"])
def undo_import(user_id: UUID, preview_id: UUID, request: Request) -> dict[str, int]:
    """Retract only observations created by this confirmation, preserving history."""
    state = request.app.state
    with state.store.transaction(write=True) as connection:
        require_capture_user(connection, user_id, state.today())
        params = (str(user_id), str(preview_id))
        row = connection.execute(
            "SELECT response_json FROM confirmation_receipts WHERE user_id=? AND id=?", params,
        ).fetchone()
        if not row:
            raise HTTPException(404, "Unknown save.")
        receipt = json.loads(row[0])
        if receipt.get("undone"):
            return {"removed": 0}
        ids = set(receipt["event_ids"])
        active = {str(event.id): event for event in get_events(connection, user_id)}
        if ids - active.keys():
            raise HTTPException(409, "A saved item has already changed.")
        now = datetime.now(UTC)
        if any((now - active[key].recorded_at).total_seconds() > 30 for key in ids):
            raise HTTPException(409, "The undo window has closed.")
        connection.executemany("INSERT INTO undone_events VALUES (?, ?)",
                               [(key, now.isoformat()) for key in ids])
        receipt["undone"] = True
        connection.execute("UPDATE confirmation_receipts SET response_json=? WHERE user_id=? AND id=?",
                           (json.dumps(receipt), *params))
        return {"removed": len(ids)}
