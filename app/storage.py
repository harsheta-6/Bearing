"""SQLite persistence for local profiles and append-only event revisions."""

import json
import sqlite3
from contextlib import closing, contextmanager
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from uuid import UUID

from app.contracts import Event, ImportBatch, User, UserContext

DEFAULT_DATABASE = Path(__file__).resolve().parent.parent / "data" / "local" / "bearing.db"


@dataclass(frozen=True)
class GapResolution:
    start_date: date
    next_start_date: date
    recorded_at: datetime

    @property
    def interval(self) -> tuple[date, date]:
        return self.start_date, self.next_start_date


class Store:
    def __init__(self, path: Path):
        self.path = path

    def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        schema = Path(__file__).with_name("db_schema.sql").read_text(encoding="utf-8")
        with self.transaction() as connection:
            connection.executescript(schema)

    @contextmanager
    def transaction(self, *, write=False):
        with closing(sqlite3.connect(self.path, timeout=10)) as connection:
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA foreign_keys = ON")
            with connection:
                connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                yield connection


def save_user(connection: sqlite3.Connection, user: User) -> None:
    values = user.model_dump(mode="json")
    connection.execute(
        """INSERT INTO users (id, nickname, dob, adolescent_mode, consent_version, consent_at)
           VALUES (:id, :nickname, :dob, :adolescent_mode, :consent_version, :consent_at)""",
        values,
    )


def get_user(connection: sqlite3.Connection, user_id: UUID) -> User | None:
    row = connection.execute("SELECT * FROM users WHERE id = ?", (str(user_id),)).fetchone()
    return User.model_validate(dict(row)) if row else None


def save_context(connection: sqlite3.Connection, context: UserContext) -> None:
    values = context.model_dump(mode="json")
    values["value_json"] = json.dumps(values["value_json"])
    connection.execute(
        """INSERT INTO user_context (id, user_id, kind, value_json, valid_from, valid_to, source)
           VALUES (:id, :user_id, :kind, :value_json, :valid_from, :valid_to, :source)""",
        values,
    )


def get_contexts(connection: sqlite3.Connection, user_id: UUID) -> list[UserContext]:
    rows = connection.execute(
        "SELECT * FROM user_context WHERE user_id = ? ORDER BY valid_from, kind, id",
        (str(user_id),),
    )
    return [_read(UserContext, row, "value_json") for row in rows]


def save_batch(connection: sqlite3.Connection, batch: ImportBatch) -> None:
    values = batch.model_dump(mode="json")
    for key in ("mapping_json", "quality_report_json"):
        values[key] = json.dumps(values[key])
    connection.execute(
        """INSERT INTO import_batches (id, user_id, filename, mapping_json,
                                       quality_report_json, imported_at)
           VALUES (:id, :user_id, :filename, :mapping_json, :quality_report_json, :imported_at)""",
        values,
    )


def get_batches(connection: sqlite3.Connection, user_id: UUID) -> list[ImportBatch]:
    rows = connection.execute(
        "SELECT * FROM import_batches WHERE user_id = ? ORDER BY imported_at, id",
        (str(user_id),),
    )
    return [_read(ImportBatch, row, "mapping_json", "quality_report_json") for row in rows]


def save_events(connection: sqlite3.Connection, events: list[Event]) -> None:
    values = [event.model_dump(mode="json") for event in events]
    for item in values:
        item["payload_json"] = json.dumps(item["payload_json"])
    connection.executemany(
        """INSERT INTO events (id, user_id, type, event_date, date_uncertainty_days,
                               payload_json, source, quality_weight, batch_id,
                               supersedes_id, recorded_at)
           VALUES (:id, :user_id, :type, :event_date, :date_uncertainty_days,
                   :payload_json, :source, :quality_weight, :batch_id,
                   :supersedes_id, :recorded_at)""",
        values,
    )


def get_events(connection: sqlite3.Connection, user_id: UUID, *, history=False) -> list[Event]:
    statement = "SELECT event.* FROM events AS event WHERE event.user_id = ?"
    if not history:
        statement += """
            AND NOT EXISTS (SELECT 1 FROM undone_events WHERE event_id = event.id)
            AND NOT EXISTS (
                SELECT 1 FROM events AS replacement
                WHERE replacement.user_id = event.user_id AND replacement.supersedes_id = event.id
            )
        """
    rows = connection.execute(statement + " ORDER BY event.event_date, event.recorded_at, event.id",
                              (str(user_id),))
    return [_read(Event, row, "payload_json") for row in rows]


def event_revision(connection: sqlite3.Connection, user_id: UUID) -> int:
    return connection.execute(
        "SELECT COUNT(*) + COUNT(u.event_id) FROM events e LEFT JOIN undone_events u ON e.id=u.event_id WHERE e.user_id = ?", (str(user_id),),
    ).fetchone()[0]


def get_gap_resolutions(connection: sqlite3.Connection, user_id: UUID) -> list[GapResolution]:
    rows = connection.execute(
        """SELECT start_date, next_start_date, recorded_at FROM gap_resolutions
           WHERE user_id = ? ORDER BY start_date, next_start_date""",
        (str(user_id),),
    )
    return [
        GapResolution(date.fromisoformat(row[0]), date.fromisoformat(row[1]), datetime.fromisoformat(row[2]))
        for row in rows
    ]


def _read(model, row, *json_columns):
    values = dict(row)
    for key in json_columns:
        values[key] = json.loads(values[key])
    return model.model_validate(values)
