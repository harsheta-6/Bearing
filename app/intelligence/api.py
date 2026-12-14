"""Separate interfaces for stored assessments and closed synthetic scenarios."""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request

from app.api import require_capture_user, require_user
from app.contracts import Contract, FeatureSnapshot
from app.intelligence.engine import evaluate, evaluate_demo
from app.intelligence.library import Reading, select, topics
from app.intelligence.meal_preview import MealPreview, SampleScenario, sample_meals
from app.intelligence.models import CurrentInferenceRequest, DemoInferenceRequest, InferenceRun
from app.intelligence.persistence import get_run, get_snapshot, save_run
from app.profiles import age_at
from app.storage import get_contexts, get_events, get_gap_resolutions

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


READING_REASONS = {
    "iron": "You logged heavy flow along with tiredness, low energy or dizziness in the last 28 days.",
    "heavy": "You logged heavy flow in the last 28 days.",
    "cramps": "You logged cramps or pain in the last 28 days.",
    "sweats": "You logged night sweats or hot flashes in the last 28 days.",
    "pcos": "You added a PCOS diagnosis to your profile.",
    "sleep": "You logged sleep difficulties or high stress in the last 28 days.",
    "stress": "You logged changes in mood or high stress in the last 28 days.",
    "bone": "This topic matches the age in your profile.",
    "fatigue": "You logged tiredness, low energy or dizziness in the last 28 days.",
    "training": "You logged heavy training in the last 28 days.",
    "irregular": "You logged irregular or missed periods in the last 28 days.",
    "care": "You shared information about missed periods and training or restricted eating.",
}


class ReadingFilters(Contract):
    diet: Literal["vegan", "vegetarian", "omnivore"] | None = None
    missed_with_training_or_restriction: bool = False


@router.post("/users/{user_id}/reading", tags=["Education"])
def reading(user_id: UUID, request: Request, filters: ReadingFilters) -> list[Reading]:
    """Reading topics only. No stage prediction, plan, diagnosis or alert."""
    state = request.app.state
    today = state.today()
    with state.store.transaction() as connection:
        user = require_capture_user(connection, user_id, today)
        contexts = {c.kind: c.value_json for c in get_contexts(connection, user_id)
                    if c.valid_from <= today and (c.valid_to is None or today <= c.valid_to)}
        age = age_at(user.dob, today)
        signals = topics(get_events(connection, user_id), today, age, "pcos" in contexts.get("condition", []))
        if filters.missed_with_training_or_restriction:
            signals.add("care")
        selected = select(state.intelligence.library, signals, age, filters.diet or contexts.get("diet"))
        return [
            item.model_copy(update={"matched_because": next(
                (READING_REASONS[tag] for tag in item.symptom_triggers if tag in signals and tag in READING_REASONS),
                None,
            )})
            for item in selected
        ]
