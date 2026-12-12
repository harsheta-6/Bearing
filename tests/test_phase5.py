import re
from datetime import date
from pathlib import Path
from typing import get_args
from uuid import uuid4
from xml.etree import ElementTree

import pytest
from fastapi.testclient import TestClient

from app.config import CONFIG_DIR, load_foundation_config
from app.intelligence.config import load_intelligence_config
from app.intelligence.engine import evaluate_demo
from app.intelligence.models import Scenario
from app.main import create_app
from scripts.evaluate_demo import DOCS, Score, bins, brier, chart, mask_starts, report, score_holdout, stress
from scripts.train_demo_model import population

DELETE = {"confirmation": "delete-local-profile"}


@pytest.fixture
def api(tmp_path):
    with TestClient(create_app(tmp_path / "privacy.db", today=lambda: date(2026, 12, 12))) as client:
        yield client


def create(api, nickname, **extra):
    result = api.post("/api/users", json={
        "consent": True, "consent_version": "test", "nickname": nickname, "dob": "1981-01-01",
        "period_status": "menstruating", "pregnancy_status": "not_pregnant",
    } | extra)
    assert result.status_code == 201
    return "/api/users/" + result.json()["user"]["id"]


def preview(api, root):
    result = api.post(root + "/imports/csv/preview", json={
        "filename": "example.csv", "text": "date,notes\n2026-01-01,first\n2026-03-01,next",
    })
    assert result.status_code == 200
    return {"preview_id": result.json()["id"], "confirmed": True}


def test_portable_history_and_cascade_are_profile_scoped(api):
    first = create(api, "Invented A")
    second = create(api, "Unrelated B")
    pending_other = preview(api, second)
    body = preview(api, first)
    saved = api.post(first + "/imports/confirm", json=body)
    assert saved.status_code == 200
    assert api.post(first + "/imports/confirm", json=body).json() == saved.json()
    gap = api.get(first + "/cycles").json()[0]
    assert api.post(first + f"/cycles/{gap['id']}/resolve", json={"resolution": "skipped_confirmed"}).is_success
    original = next(e for e in saved.json()["events"] if e["type"] == "period_start")
    assert api.post(first + f"/events/{original['id']}/corrections", json={
        "event_date": original["event_date"], "type": "period_start", "payload_json": {"notes": "Corrected"},
    }).is_success
    assert api.post(first + "/checkins", json={
        "request_id": str(uuid4()), "event_date": "2026-12-12", "cadence": "daily", "answers": {"energy": 2},
    }).is_success
    assert api.put(first + "/prompt-preferences", json={"enabled": True}).is_success
    assert api.post(first + "/prompts/next").json()
    assessment = api.post(first + "/inference").json()
    pending = preview(api, first)
    assert len(api.app.state.ingestion._pending) == 2
    response = api.get(first + "/export")
    assert response.headers["content-disposition"] == 'attachment; filename="bearing-records.json"'
    assert response.headers["cache-control"] == "no-store"
    data = response.json()
    assert data["profile"]["nickname"] == "Invented A" and data["contexts"]
    assert data["events"] == api.get(first + "/timeline?history=true").json()["events"]
    assert any(e["supersedes_id"] == original["id"] for e in data["events"])
    assert data["imports"] == [saved.json()["batch"]]
    assert data["gap_resolutions"][0]["start_date"] == "2026-01-01"
    assert data["prompt_preferences"]["enabled"] and len(data["prompt_history"]) == 1
    assert data["feature_snapshots"] == [assessment["snapshot"]]
    assert data["assessments"][0]["result"] == assessment["result"]
    assert all(s not in response.text for s in ("Unrelated B", pending["preview_id"], "fingerprint"))

    assert api.request("DELETE", first, json=DELETE).status_code == 204
    assert api.request("DELETE", first, json=DELETE).status_code == 404
    for suffix in ("", "/export", "/timeline", "/overview", "/brief.pdf"):
        assert api.get(first + suffix).status_code == 404
    assert api.post(first + "/imports/confirm", json=pending).status_code == 404
    assert len(api.app.state.ingestion._pending) == 1
    with api.app.state.store.transaction() as connection:
        assert not connection.execute("PRAGMA foreign_key_check").fetchall()
        for table in ("user_context", "events", "import_batches", "gap_resolutions", "confirmation_receipts",
                      "feature_snapshots", "inference_results", "checkin_receipts", "prompt_preferences",
                      "prompt_receipts"):
            assert not connection.execute(f"SELECT 1 FROM {table} WHERE user_id = ?", (first.split("/")[-1],)).fetchone()
    assert api.post(second + "/imports/confirm", json=pending_other).is_success
    assert api.get(second + "/export").json()["profile"]["nickname"] == "Unrelated B"


@pytest.mark.parametrize("body", [None, {}, {"confirmation": True}, {"confirmation": "cancel"}])
def test_delete_needs_explicit_confirmation(api, body):
    root = create(api, "Saved")
    response = api.request("DELETE", root, json=body)
    assert response.status_code == 422 and response.headers["cache-control"] == "no-store"
    assert api.get(root).status_code == 200


def test_privacy_controls_work_even_when_capture_is_blocked(api):
    root = create(api, "Blocked", pregnancy_status="pregnant")
    assert api.get(root + "/export").json()["events"] == []
    assert api.request("DELETE", root, json=DELETE).status_code == 204


def test_overview_reads_do_not_accumulate_snapshot_history(api):
    root = create(api, "Sample")
    for _ in range(2):
        response = api.get(root + "/overview")
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert response.json()["result"]["result_json"]["top_stage"] is None
    data = api.get(root + "/export").json()
    assert data["feature_snapshots"] == data["assessments"] == []


@pytest.fixture(scope="module")
def config():
    return load_intelligence_config(CONFIG_DIR, load_foundation_config())


def test_reliability_edges_and_brier():
    rows = [Score(label, 18, 0.5, p, False, False, 0) for label, p in [(0, 0), (0, 0.2), (1, 1)]]
    assert brier(rows) == pytest.approx(0.04 / 3)
    assert brier(rows, "baseline") == 0.25
    assert list(bins(rows, "model")) == [(0, 1, 0, 0), (1, 1, 0.2, 0), (4, 1, 1, 1)]


def test_nested_masks_keep_anchor_and_never_confirm_new_gaps(config):
    _, holdout, _ = population(config.model.seed, config.quality)
    for person, _, _, history in holdout:
        previous = {e.event_date for e in history.events if e.type == "period_start"}
        latest = max(previous)
        for count in (3, 4, 5):
            masked = mask_starts(history, count, person)
            current = {e.event_date for e in masked.events if e.type == "period_start"}
            assert current < previous and len(current) == 11 - count and latest in current
            assert all(g in history.gaps and set(g.interval) <= current for g in masked.gaps)
            previous = current


def test_frozen_evaluation_matches_artifacts_and_gate_checks(config):
    scores = score_holdout(config)
    assert all(len(rows) == 40 for rows in scores.values())
    assert stress(config) == (40, 40, "reproductive", 40)
    assert (DOCS / "evaluation.md").read_text(encoding="utf-8") == report(config, scores)
    assert (DOCS / "evaluation.svg").read_text(encoding="utf-8") == chart(scores)
    ElementTree.fromstring(chart(scores))


def test_review_boundaries_and_product_copy(config):
    forbidden = re.compile(
        r"\b(calories?|weight loss|lose weight|dieting|BMI|all clear|nothing to flag|"
        r"you (have|have developed) (PCOS|endometriosis|perimenopause|anaemia))\b", re.I,
    )
    for path in (Path(__file__).parents[1] / "frontend/src").rglob("*.tsx"):
        assert not forbidden.search(path.read_text(encoding="utf-8")), path
    for entry in config.knowledge.entries:
        assert entry.source_id in config.sources
        assert not forbidden.search(entry.model_dump_json())
        if "adolescent" in entry.stage_tags:
            assert entry.adolescent_safe and "weight" not in entry.model_dump_json().lower()
    for rule in config.rules.rules:
        assert not rule.enabled and rule.review_status == "pending"
        assert not forbidden.search(rule.message)
    for scenario in get_args(Scenario):
        run = evaluate_demo(scenario, config)
        assert not forbidden.search(run.model_dump_json())
        if scenario == "adolescent":
            assert run.decision_context.trusted_adult
            assert all(item.adolescent_safe for item in run.plan)
