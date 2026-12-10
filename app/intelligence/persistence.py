"""Immutable Phase 2 snapshots and decision replay in an existing SQLite store."""

import json
from sqlite3 import Connection
from uuid import UUID

from app.contracts import FeatureSnapshot, InferenceResult
from app.intelligence.models import InferenceRun


def save_run(connection: Connection, run: InferenceRun) -> None:
    if run.synthetic:
        raise ValueError("synthetic scenario runs are not persisted to the local profile database")
    snapshot, result = run.snapshot, run.result
    connection.execute(
        "INSERT INTO feature_snapshots (id, user_id, snapshot_json) VALUES (?, ?, ?)",
        (str(snapshot.id), str(snapshot.user_id), snapshot.model_dump_json()),
    )
    connection.execute(
        """INSERT INTO inference_results (id, user_id, snapshot_id, result_json, decision_json)
           VALUES (?, ?, ?, ?, ?)""",
        (str(result.id), str(result.user_id), str(result.snapshot_id), result.model_dump_json(),
         run.model_dump_json(exclude={"snapshot", "result"})),
    )


def get_snapshot(connection: Connection, user_id: UUID, snapshot_id: UUID) -> FeatureSnapshot | None:
    row = connection.execute(
        "SELECT snapshot_json FROM feature_snapshots WHERE user_id = ? AND id = ?",
        (str(user_id), str(snapshot_id)),
    ).fetchone()
    return FeatureSnapshot.model_validate_json(row["snapshot_json"]) if row else None


def get_run(connection: Connection, user_id: UUID, run_id: UUID) -> InferenceRun | None:
    row = connection.execute(
        """SELECT result.result_json, result.decision_json, snapshot.snapshot_json
           FROM inference_results AS result JOIN feature_snapshots AS snapshot
           ON snapshot.user_id = result.user_id AND snapshot.id = result.snapshot_id
           WHERE result.user_id = ? AND result.id = ?""",
        (str(user_id), str(run_id)),
    ).fetchone()
    if row is None:
        return None
    return InferenceRun(
        **json.loads(row["decision_json"]),
        snapshot=FeatureSnapshot.model_validate_json(row["snapshot_json"]),
        result=InferenceResult.model_validate_json(row["result_json"]),
    )
