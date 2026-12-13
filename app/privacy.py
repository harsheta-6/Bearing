"""Local profile portability and removal, independent of clinical eligibility."""

import json
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response

from app.api import require_user
from app.contracts import Contract
from app.prompts import preferences
from app.storage import get_batches, get_contexts, get_events, get_gap_resolutions

router = APIRouter(prefix="/api/users", tags=["Profiles"])


class DeleteProfile(Contract):
    confirmation: Literal["delete-local-profile"]


@router.get("/{user_id}/export", response_class=Response)
def export_profile(user_id: UUID, request: Request) -> Response:
    """Download one consistent snapshot, including corrections and saved assessments."""
    with request.app.state.store.transaction() as connection:
        user = require_user(connection, user_id)
        params = (str(user_id),)
        snapshots = connection.execute(
            "SELECT snapshot_json FROM feature_snapshots WHERE user_id = ? ORDER BY rowid", params,
        )
        results = connection.execute(
            "SELECT result_json, decision_json FROM inference_results WHERE user_id = ? ORDER BY rowid",
            params,
        )
        prompts = connection.execute(
            """SELECT kind, period_key, shown_on, dismissed FROM prompt_receipts
               WHERE user_id = ? ORDER BY shown_on, kind""", params,
        )
        document = {
            "format": "bearing-local-v1",
            "exported_at": datetime.now(UTC).isoformat(),
            "profile": user.model_dump(mode="json"),
            "contexts": [item.model_dump(mode="json") for item in get_contexts(connection, user_id)],
            "events": [item.model_dump(mode="json")
                       for item in get_events(connection, user_id, history=True)],
            "imports": [item.model_dump(mode="json") for item in get_batches(connection, user_id)],
            "undone_events": [dict(row) for row in connection.execute(
                "SELECT event_id, undone_at FROM undone_events JOIN events ON id=event_id WHERE user_id=?", params)],
            "unknown_gaps": [dict(row) for row in connection.execute(
                "SELECT start_date, next_start_date, recorded_at FROM unknown_gaps WHERE user_id=?", params)],
            "gap_resolutions": [
                {"start_date": gap.start_date.isoformat(), "next_start_date": gap.next_start_date.isoformat(),
                 "recorded_at": gap.recorded_at.isoformat()}
                for gap in get_gap_resolutions(connection, user_id)
            ],
            "feature_snapshots": [json.loads(row[0]) for row in snapshots],
            "assessments": [{"result": json.loads(row[0]), "decision": json.loads(row[1])}
                            for row in results],
            "prompt_preferences": preferences(connection, user_id).model_dump(mode="json"),
            "prompt_history": [dict(row) | {"dismissed": bool(row["dismissed"])} for row in prompts],
        }
    return Response(
        json.dumps(document, ensure_ascii=False, indent=2), media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="bearing-records.json"'},
    )


@router.delete("/{user_id}", status_code=204)
def delete_profile(user_id: UUID, body: DeleteProfile, request: Request) -> Response:
    """Remove all dependent rows via foreign keys, then drop in-memory previews."""
    state = request.app.state
    with state.store.transaction(write=True) as connection:
        connection.execute("PRAGMA secure_delete = ON")
        if not connection.execute("DELETE FROM users WHERE id = ?", (str(user_id),)).rowcount:
            raise HTTPException(404, "unknown profile")
    state.ingestion.discard_previews(user_id)
    return Response(status_code=204)
