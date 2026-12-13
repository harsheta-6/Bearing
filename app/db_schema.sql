PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    nickname TEXT NOT NULL CHECK (length(nickname) BETWEEN 1 AND 60),
    dob TEXT NOT NULL,
    adolescent_mode INTEGER NOT NULL CHECK (adolescent_mode IN (0, 1)),
    consent_version TEXT NOT NULL,
    consent_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_context (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    value_json TEXT NOT NULL,
    valid_from TEXT NOT NULL,
    valid_to TEXT,
    source TEXT NOT NULL CHECK (source IN ('onboarding', 'profile_update', 'checkin', 'imported')),
    CHECK (valid_to IS NULL OR valid_to >= valid_from),
    UNIQUE (user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_user_context_user_dates
    ON user_context(user_id, valid_from, valid_to);

CREATE TABLE IF NOT EXISTS import_batches (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    mapping_json TEXT NOT NULL,
    quality_report_json TEXT NOT NULL,
    imported_at TEXT NOT NULL,
    UNIQUE (user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_import_batches_user_time
    ON import_batches(user_id, imported_at);

CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('period_start', 'period_end', 'flow', 'symptom', 'checkin', 'note')),
    event_date TEXT NOT NULL,
    date_uncertainty_days INTEGER NOT NULL DEFAULT 0 CHECK (date_uncertainty_days >= 0),
    payload_json TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL CHECK (source IN ('logged_same_day', 'logged_late', 'imported', 'extracted_text', 'recalled')),
    quality_weight REAL NOT NULL CHECK (quality_weight >= 0 AND quality_weight <= 1),
    batch_id TEXT,
    supersedes_id TEXT,
    recorded_at TEXT NOT NULL,
    UNIQUE (user_id, id),
    FOREIGN KEY (user_id, batch_id) REFERENCES import_batches(user_id, id),
    FOREIGN KEY (user_id, supersedes_id) REFERENCES events(user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_events_user_date
    ON events(user_id, event_date, recorded_at);
CREATE INDEX IF NOT EXISTS idx_events_user_type_date
    ON events(user_id, type, event_date);
CREATE INDEX IF NOT EXISTS idx_events_user_batch
    ON events(user_id, batch_id);
CREATE INDEX IF NOT EXISTS idx_events_user_supersedes
    ON events(user_id, supersedes_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_events_single_replacement
    ON events(user_id, supersedes_id) WHERE supersedes_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS gap_resolutions (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_date TEXT NOT NULL,
    next_start_date TEXT NOT NULL,
    recorded_at TEXT NOT NULL,
    CHECK (start_date < next_start_date),
    PRIMARY KEY (user_id, start_date, next_start_date)
);

CREATE TABLE IF NOT EXISTS confirmation_receipts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fingerprint TEXT NOT NULL,
    response_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feature_snapshots (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    snapshot_json TEXT NOT NULL,
    UNIQUE (user_id, id)
);

CREATE TABLE IF NOT EXISTS inference_results (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    snapshot_id TEXT NOT NULL,
    result_json TEXT NOT NULL,
    decision_json TEXT NOT NULL,
    FOREIGN KEY (user_id, snapshot_id) REFERENCES feature_snapshots(user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_inference_results_user
    ON inference_results(user_id, id);

CREATE TABLE IF NOT EXISTS checkin_receipts (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    response_json TEXT NOT NULL,
    PRIMARY KEY (user_id, request_id)
);

CREATE TABLE IF NOT EXISTS prompt_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    preferences_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS prompt_receipts (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    period_key TEXT NOT NULL,
    shown_on TEXT NOT NULL,
    dismissed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, kind, period_key)
);

CREATE TABLE IF NOT EXISTS unknown_gaps (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_date TEXT NOT NULL,
    next_start_date TEXT NOT NULL,
    recorded_at TEXT NOT NULL,
    PRIMARY KEY (user_id, start_date, next_start_date)
);

CREATE TABLE IF NOT EXISTS undone_events (
    event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
    undone_at TEXT NOT NULL
);
