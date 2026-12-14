"""Separate interfaces for stored assessments and closed synthetic scenarios."""

from datetime import timedelta
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request

from app.api import require_capture_user, require_user
from app.contracts import Contract, FeatureSnapshot, UserContext
from app.intelligence.engine import evaluate, evaluate_demo
from app.intelligence.library import Reading
from app.intelligence.local_reading import reading_for_profile
from app.intelligence.reading_history import reading_history
from app.intelligence.meal_preview import MealPreview, SampleScenario, sample_meals
from app.intelligence.models import CurrentInferenceRequest, DemoInferenceRequest, InferenceRun
from app.intelligence.persistence import get_run, get_snapshot, save_run
from app.profiles import active_declarations, age_at
from app.storage import get_contexts, get_events, get_gap_resolutions, save_context

router = APIRouter(prefix="/api", tags=["Inference"])


@router.get("/demo/meal-preview", tags=["Education"])
def meal_preview(request: Request, scenario: SampleScenario = "hero", exclude_soy: bool = False) -> MealPreview:
    return sample_meals(scenario, request.app.state.intelligence.quality, exclude_soy)


@router.post("/demo/inference")
def demo(body: DemoInferenceRequest, request: Request) -> InferenceRun:
    """Run one built-in invented scenario without accessing local profiles."""
    _validate_query(request)
    try:
        return evaluate_demo(body.scenario, request.app.state.intelligence)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.post("/users/{user_id}/inference", status_code=201)
def infer(
    user_id: UUID, request: Request, body: CurrentInferenceRequest | None = None,
) -> InferenceRun:
    """Store a current feature snapshot and decision for a local profile."""
    return _current_run(user_id, request, persist=True)


@router.get("/users/{user_id}/overview")
def overview(user_id: UUID, request: Request) -> InferenceRun:
    """Summarize the local record without retaining another copy of the history."""
    return _current_run(user_id, request, persist=False)


def _current_run(user_id: UUID, request: Request, *, persist: bool) -> InferenceRun:
    _validate_query(request)
    state = request.app.state
    with state.store.transaction(write=persist) as connection:
        user = require_user(connection, user_id)
        run = evaluate(
            user, get_contexts(connection, user_id), get_events(connection, user_id),
            get_gap_resolutions(connection, user_id), state.today(), state.intelligence,
        )
        if persist:
            save_run(connection, run)
        return run


@router.get("/users/{user_id}/inference/{run_id}")
def inference(user_id: UUID, run_id: UUID, request: Request) -> InferenceRun:
    """Retrieve the stored decision without recomputing it."""
    with request.app.state.store.transaction() as connection:
        run = get_run(connection, user_id, run_id)
        if run is None:
            raise HTTPException(status_code=404, detail="unknown inference run")
        return run


@router.get("/users/{user_id}/feature-snapshots/{snapshot_id}")
def snapshot(user_id: UUID, snapshot_id: UUID, request: Request) -> FeatureSnapshot:
    """Retrieve the immutable feature snapshot used for a decision."""
    with request.app.state.store.transaction() as connection:
        data = get_snapshot(connection, user_id, snapshot_id)
        if data is None:
            raise HTTPException(status_code=404, detail="unknown feature snapshot")
        return data


def _validate_query(request: Request) -> None:
    if request.query_params:
        raise HTTPException(status_code=422, detail="this endpoint does not accept query parameters")


class ReadingFilters(Contract):
    diet: Literal["vegan", "vegetarian", "omnivore"] | None = None
    missed_with_training_or_restriction: bool = False


class ReadingContextUpdate(Contract):
    diet: Literal["vegan", "vegetarian", "omnivore"] | None = None


class ReadingContext(ReadingContextUpdate):
    answered: bool = False


@router.get("/users/{user_id}/reading-context", tags=["Education"])
def get_reading_context(user_id: UUID, request: Request) -> ReadingContext:
    state = request.app.state
    today = state.today()
    with state.store.transaction() as connection:
        require_capture_user(connection, user_id, today)
        declarations = active_declarations(get_contexts(connection, user_id), today)
        return ReadingContext(diet=declarations.get("diet"), answered="diet" in declarations)


@router.put("/users/{user_id}/reading-context", tags=["Education"])
def save_reading_context(user_id: UUID, body: ReadingContextUpdate, request: Request) -> ReadingContext:
    state = request.app.state
    today = state.today()
    with state.store.transaction(write=True) as connection:
        require_capture_user(connection, user_id, today)
        connection.execute("DELETE FROM user_context WHERE user_id=? AND kind='diet' AND valid_from=?",
                           (str(user_id), today.isoformat()))
        connection.execute(
            """UPDATE user_context SET valid_to=? WHERE user_id=? AND kind='diet'
               AND valid_from<? AND (valid_to IS NULL OR valid_to>=?)""",
            ((today - timedelta(days=1)).isoformat(), str(user_id), today.isoformat(), today.isoformat()),
        )
        save_context(connection, UserContext(
            id=uuid4(), user_id=user_id, kind="diet", value_json=body.diet,
            valid_from=today, source="profile_update",
        ))
    return ReadingContext(diet=body.diet, answered=True)


@router.post("/users/{user_id}/reading", tags=["Education"])
def reading(user_id: UUID, request: Request, filters: ReadingFilters) -> list[Reading]:
    """Reading topics only. No stage prediction, plan, diagnosis or alert."""
    state = request.app.state
    today = state.today()
    with state.store.transaction() as connection:
        user = require_capture_user(connection, user_id, today)
        contexts = active_declarations(get_contexts(connection, user_id), today)
        age = age_at(user.dob, today)
        events = get_events(connection, user_id)
        resolved = {gap.interval for gap in get_gap_resolutions(connection, user_id)}
        history = reading_history(user_id, events, today, resolved, state.ingestion.gap_threshold)
        return reading_for_profile(
            state.intelligence.reading_graph, events, today, age, contexts,
            filters.diet, filters.missed_with_training_or_restriction, history,
        )
