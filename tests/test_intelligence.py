import math
import shutil
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
import yaml
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import CONFIG_DIR, load_foundation_config
from app.contracts import Source
from app.intelligence.config import load_intelligence_config
from app.intelligence.engine import evaluate
from app.intelligence.features import build_features, maturity_for
from app.intelligence.invented import DEMO_DATE, invented_history
from app.intelligence.model import CYCLE_FEATURES, ModelArtifact
from app.main import create_app
from scripts.train_demo_model import train_model

NOW = datetime(2026, 12, 1, 12, tzinfo=UTC)


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path / "bearing.db", today=lambda: DEMO_DATE)) as api:
        yield api


def _demo(api, scenario):
    response = api.post("/api/demo/inference", json={"scenario": scenario})
    assert response.status_code == 200, response.text
    run = response.json()
    assert run["synthetic"] and run["scenario"] == scenario
    return run


def _profile(api, **fields):
    response = api.post("/api/users", json={
        "nickname": "Invented test profile", "dob": "1981-12-01", "consent": True,
        "consent_version": "test", "period_status": "menstruating",
        "pregnancy_status": "not_pregnant", "medication_context": ["none"],
    } | fields)
    assert response.status_code == 201, response.text
    return "/api/users/" + response.json()["user"]["id"]


def _local_run(api, profile):
    response = api.post(f"{profile}/inference")
    assert response.status_code == 201, response.text
    return response.json()


def _output(run):
    return run["result"]["result_json"]


def test_hero_decomposition_hormonal_mask_copper_and_pcos(client):
    hero = _demo(client, "hero")
    output = _output(hero)
    assert output["top_stage"] == "perimenopause" and output["maturity"] == "L3"
    probabilities = output["stage_probs"]
    assert sum(probabilities.values()) == pytest.approx(1.0)
    contributions = output["contributions"]
    reconstructed = hero["model"]["age_log_odds_offset"] + sum(item["effect"] for item in contributions)
    assert reconstructed == pytest.approx(hero["model"]["total_log_odds"], abs=1e-12)
    assert 1 / (1 + math.exp(-reconstructed)) == pytest.approx(probabilities["perimenopause"], abs=1e-12)
    assert [sum(item["category"] == category for item in hero["plan"])
            for category in ("food", "movement", "watch")] == [3, 2, 1]
    assert all(item["source_citation"].startswith("https://") for item in hero["plan"])
    assert all(item["review_status"] == "pending" and not item["enabled"] for item in hero["plan"])
    assert output["what_would_help"]

    hormonal = _demo(client, "hero_hormonal")
    for item in _output(hormonal)["contributions"]:
        if item["feature"] in CYCLE_FEATURES:
            assert item["value"] == item["effect"] == 0.0
    assert _output(hormonal)["confidence"] == "low"
    assert hormonal["snapshot"]["features_json"]["raw"] == hero["snapshot"]["features_json"]["raw"]
    copper = _demo(client, "hero_copper")
    assert _output(copper)["stage_probs"] == probabilities
    pcos = _demo(client, "reproductive_pcos")
    assert _output(pcos)["top_stage"] == "reproductive"
    pcos_features = pcos["snapshot"]["features_json"]
    assert pcos_features["context"]["cycle_multiplier"] == 0.5
    assert pcos_features["raw"]["cycle_variability"] > pcos_features["adjusted"]["cycle_variability"] > 0


def test_prior_only_sparse_and_posterior_margin_cap(client):
    sparse = _demo(client, "sparse")
    assert _output(sparse)["confidence"] == "low"
    audit = sparse["snapshot"]["features_json"]
    assert audit["effective_cycles"] == 0.5 and audit["pending_gaps"] == 1
    assert audit["raw"]["vasomotor_signal"] > 0
    assert set(audit["adjusted"].values()) == {0.0}
    assert sparse["model"]["evidence_gate"] == "prior_only"
    assert sparse["model"]["total_log_odds"] == sparse["model"]["age_log_odds_offset"]
    assert all(item["effect"] == 0 for item in _output(sparse)["contributions"])

    config = load_intelligence_config(CONFIG_DIR, load_foundation_config())
    profile = invented_history("close score", 45, (30,) * 8, (), config.quality)
    run = evaluate(profile.user, profile.contexts, profile.events, profile.gaps, DEMO_DATE,
                   config, scenario="hero")
    assert run.result.result_json.maturity == "L3"
    assert run.model.probability_margin < 0.2
    assert run.model.confidence_basis == {"maturity": "high", "probability_margin": "low", "inputs": "high"}
    assert run.result.result_json.confidence == "low"


def test_condition_specific_plan_items_need_the_observed_symptom(client):
    pcos = _demo(client, "reproductive_pcos")
    assert {"gentle_period_movement", "pcos_activity"} <= {item["id"] for item in pcos["plan"]}
    hero = _demo(client, "hero")
    assert "cramps" not in hero["snapshot"]["features_json"]["observed_symptom_days"]
    assert "gentle_period_movement" not in {item["id"] for item in hero["plan"]}
    assert "regular_strength" in {item["id"] for item in hero["plan"]}
    adolescent = _demo(client, "adolescent")
    assert "cramps" in adolescent["snapshot"]["features_json"]["observed_symptom_days"]
    assert "gentle_period_movement" in {item["id"] for item in adolescent["plan"]}


def test_synthetic_plan_safety_diet_adolescent_and_urgent_precedence(client):
    vegan = _demo(client, "hero_vegan")
    assert all("vegan" in item["dietary_tags"] for item in vegan["plan"] if item["category"] == "food")
    adolescent = _demo(client, "adolescent")
    assert _output(adolescent)["stage_probs"] == {"adolescent": 1.0}
    assert all(item["adolescent_safe"] and item["min_age"] <= 15 for item in adolescent["plan"])
    assert adolescent["alerts"][0]["rule_id"] == "heavy_flow_affects_daily_life"
    urgent = _demo(client, "urgent_out_of_scope")
    assert urgent["snapshot"]["features_json"]["context"]["scope_reasons"] == ["pregnant"]
    assert _output(urgent)["status"] == "urgent_interrupt"
    assert _output(urgent)["what_would_help"] == []
    assert urgent["model"] is None and urgent["plan"] == []
    postmeno = _demo(client, "postmenopausal_bleeding")
    assert _output(postmeno)["status"] == "out_of_scope"
    assert postmeno["alerts"][0]["level"] == "see_doctor_soon"
    assert postmeno["alerts"][0]["evidence_json"]["source_citation"].endswith("post-menopausal-bleeding/")
    unknown = _demo(client, "unknown_context")
    assert _output(unknown)["gate_reason"] == "declared_status_unknown"
    assert unknown["plan"] == [] and _output(unknown)["stage_probs"] == {}


def test_ordinary_profiles_abstain_and_demo_rejects_caller_data(client):
    path = _profile(client)
    for day in ("2026-07-01", "2026-08-02", "2026-09-02", "2026-10-04", "2026-11-04"):
        response = client.post(f"{path}/events", json={"type": "period_start", "event_date": day})
        assert response.status_code == 201
    run = _local_run(client, path)
    assert not run["synthetic"] and run["scenario"] is None and run["model"] is None
    assert _output(run)["gate_reason"] == "reviewed_model_unavailable"
    assert _output(run)["stage_probs"] == {} and run["alerts"] == run["plan"] == []
    assert any("not assessed" in line for line in _output(run)["limitations"])
    assert run["snapshot"]["features_json"]["effective_cycles"] == 4
    assert client.post(f"{path}/inference", json={"as_of_date": "2026-10-01"}).status_code == 422
    assert client.post(f"{path}/inference?as_of_date=2026-10-01").status_code == 422
    for payload in ({"scenario": path}, {"scenario": "hero", "user_id": path.split("/")[-1]},
                    {"scenario": "hero", "events": []}, {"scenario": "hero", "urgent": True}):
        assert client.post("/api/demo/inference", json=payload).status_code == 422
    assert client.post("/api/demo/inference?user_id=anything", json={"scenario": "hero"}).status_code == 422
    imagined = _demo(client, "hero")
    assert client.get(f"{path}/inference/{imagined['result']['id']}").status_code == 404
    blocked = _local_run(client, _profile(client, pregnancy_status="pregnant"))
    assert _output(blocked)["status"] == "out_of_scope"
    assert _output(blocked)["what_would_help"] == []
    assert blocked["alerts"] == blocked["plan"] == []


@pytest.mark.parametrize(("cycles", "expected"), [
    (1.5, "L0"), (2.0, "L1"), (2.5, "L1"), (3.0, "L2"), (5.5, "L2"), (6.0, "L3"),
])
def test_maturity_thresholds(cycles, expected):
    assert maturity_for(cycles, load_foundation_config()["quality"]["maturity"]) == expected


def test_features_keep_window_provenance_and_do_not_bridge_unresolved_gaps():
    quality = load_foundation_config()["quality"]
    profile = invented_history(
        "feature audit", 45, (25, 65, 41, 31), (
            (0, "night_sweats", 4), (0, "night_sweats", 2), (27, "hot_flushes", 2),
            (28, "hot_flashes", 5), (2, "mood_changes", 3),
        ), quality, recalls={0: 4}, pending={1},
        declarations={"condition": ["pcos", "thyroid_condition"], "medication": ["recent_hormonal_stop"]},
    )
    duplicate = profile.events[0].model_copy(update={
        "id": uuid4(), "source": Source.IMPORTED, "date_uncertainty_days": 0,
        "payload_json": {}, "quality_weight": 0.8,
    })
    derived = build_features(profile.user, profile.contexts, profile.events + [duplicate],
                             profile.gaps, DEMO_DATE, NOW, quality, "test")
    audit = derived.snapshot.features_json
    assert audit["effective_cycles"] == 2.5
    assert audit["recalled_cycles"] == audit["pending_gaps"] == 1
    assert audit["confirmed_60_day_intervals"] == 0
    assert audit["cycle_length_range_days"] == 16
    assert audit["weighted_mean_cycle_length_days"] is not None
    assert audit["weighted_sd_cycle_length_days"] > 0
    assert audit["cycle_length_trend_days_per_interval"] == pytest.approx(20 / 7)
    assert [pair["first_index"] for pair in audit["consecutive_differences"]] == [2]
    first = audit["cycle_intervals"][0]["start"]
    assert set(first["sources"]) == {"imported", "recalled"}
    assert len(first["event_ids"]) == 2 and first["quality_weight"] == 0.5
    assert first["recalls"][0]["earliest_date"] == profile.events[0].payload_json["earliest_date"]
    assert audit["observed_symptom_days"] == {"hot_flashes": 1, "mood_changes": 1, "night_sweats": 1}
    assert audit["observed_symptom_days_per_week"]["night_sweats"] == 0.25
    assert set(audit["context"]["confounders"]) == {"pcos", "thyroid_condition", "recent_hormonal_stop"}
    assert audit["context"]["cycle_multiplier"] == 0.5
    assert audit["context_inputs"] and len(derived.snapshot.input_event_ids) == 10


def test_features_use_last_twelve_physical_intervals():
    quality = load_foundation_config()["quality"]
    profile = invented_history("rolling window", 44, (90, 61, 48) + (34,) * 12, (), quality)
    feature_set = build_features(profile.user, profile.contexts, profile.events, profile.gaps,
                                 DEMO_DATE, NOW, quality, "test")
    audit = feature_set.snapshot.features_json
    assert feature_set.snapshot.window_cycles == audit["eligible_cycles"] == 12
    assert audit["median_cycle_length_days"] == 34
    assert audit["gap_resolutions"] == []
    assert audit["raw"]["confirmed_long_interval"] == 0


def test_snapshot_replays_across_correction_config_change_and_upgrade(tmp_path):
    database = tmp_path / "legacy.db"
    old_schema = (Path(__file__).resolve().parent.parent / "app" / "db_schema.sql").read_text(encoding="utf-8")
    with sqlite3.connect(database) as connection:
        connection.executescript(old_schema.partition("CREATE TABLE IF NOT EXISTS feature_snapshots")[0])
        assert not connection.execute(
            "SELECT name FROM sqlite_master WHERE name = 'feature_snapshots'",
        ).fetchone()
    copied_config = tmp_path / "config"
    shutil.copytree(CONFIG_DIR, copied_config)
    with TestClient(create_app(database, today=lambda: DEMO_DATE, config_dir=copied_config)) as api:
        profile = _profile(api, last_period_start="2026-11-03")
        original = api.get(f"{profile}/timeline").json()["events"][0]
        frozen = _local_run(api, profile)
        response = api.post(f"{profile}/events/{original['id']}/corrections", json={
            "type": "period_start", "event_date": "2026-11-04",
        })
        assert response.status_code == 201
        replacement_id = response.json()["id"]
    rules = copied_config / "rules.yaml"
    rules.write_text(rules.read_text(encoding="utf-8").replace("0.1.0", "0.1.1"), encoding="utf-8")
    with TestClient(create_app(database, today=lambda: DEMO_DATE, config_dir=copied_config)) as api:
        result_id = frozen["result"]["id"]
        snapshot_id = frozen["snapshot"]["id"]
        assert api.get(f"{profile}/inference/{result_id}").json() == frozen
        assert api.get(f"{profile}/feature-snapshots/{snapshot_id}").json() == frozen["snapshot"]
        other = _profile(api)
        assert api.get(f"{other}/inference/{result_id}").status_code == 404
        assert api.get(f"{other}/feature-snapshots/{snapshot_id}").status_code == 404
        fresh = _local_run(api, profile)
        assert fresh["snapshot"]["input_event_ids"] == [replacement_id]
        assert fresh["config_digest"] != frozen["config_digest"]
        assert frozen["snapshot"]["input_event_ids"] == [original["id"]]


@pytest.mark.parametrize(("filename", "section", "field", "value"), [
    ("demo_rules.yaml", "rules", "enabled", True),
    ("demo_rules.yaml", "rules", "predicate", "evaluate arbitrary expression"),
    ("demo_kb.yaml", "entries", "enabled", True),
    ("demo_kb.yaml", "entries", "source_id", "unregistered"),
    ("rules.yaml", None, "rules", [{"enabled": True}]),
])
def test_configuration_rejects_invalid_rules_and_unreviewed_activation(tmp_path, filename, section, field, value):
    copied_config = tmp_path / "config"
    shutil.copytree(CONFIG_DIR, copied_config)
    config_path = copied_config / filename
    settings = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    target = settings[section][0] if section else settings
    target[field] = value
    config_path.write_text(yaml.safe_dump(settings), encoding="utf-8")
    with pytest.raises((ValidationError, ValueError)):
        with TestClient(create_app(tmp_path / "test.db", config_dir=copied_config)):
            pass


def test_model_reproduction_split_direction_and_runtime_digest(tmp_path):
    foundation = load_foundation_config()
    original = ModelArtifact.model_validate_json((CONFIG_DIR / "demo_model.json").read_text(encoding="utf-8"))
    reproduced = train_model(original.seed, foundation["quality"])
    assert reproduced.model_dump(mode="json") == original.model_dump(mode="json")
    assert not original.objective.intercept_fitted
    assert original.objective.fitted_train_loss < original.objective.initial_train_loss
    assert len(original.split.train_ids) == 160 and len(original.split.holdout_ids) == 40
    assert set(original.split.train_ids).isdisjoint(original.split.holdout_ids)
    assert all(value >= 0 for value in original.coefficients.values())
    assert original.coefficients["confirmed_long_interval"] > 0
    assert original.coefficients["vasomotor_signal"] > 0
    changed_quality = foundation["quality"] | {"version": "untrained-mismatch"}
    with pytest.raises(ValueError, match="training configuration"):
        load_intelligence_config(CONFIG_DIR, foundation | {"quality": changed_quality})


def test_claim_ledger_rejects_changed_myths_and_insecure_sources():
    from app.intelligence.claim_ledger import check_ledger, ledger_for

    catalog = {
        "sources": {"source": "https://example.org/reference"},
        "entries": [{"id": "card", "source": "source", "review_status": "source_checked", "checked_at": "2026-12-13"}],
        "myths": [{"question": "Example?", "answer": "Fictional answer.", "links": ["card"],
                   "url": "https://example.org/myth", "checked_at": "2026-12-13"}],
    }
    ledger = ledger_for(catalog)
    catalog["myths"][0]["answer"] = "Changed text."
    with pytest.raises(ValueError, match="matching claim ledger"):
        check_ledger(catalog, ledger)
    catalog["myths"][0]["url"] = "http://example.org/myth"
    with pytest.raises(ValueError, match="HTTPS"):
        ledger_for(catalog)
    catalog["myths"][0]["url"] = "https://example.org/myth"
    catalog["myths"][0]["links"] = ["missing"]
    with pytest.raises(ValueError, match="Invalid myth claim links"):
        ledger_for(catalog)


def test_wave1_review_package_rejects_enabling_red_flags(tmp_path, monkeypatch):
    import json
    import shutil
    from scripts import export_wave1_review

    for name in ("library.yaml", "claim_ledger.json", "red_flag_review.json"):
        shutil.copyfile(export_wave1_review.CONFIG_DIR / name, tmp_path / name)
    monkeypatch.setattr(export_wave1_review, "CONFIG_DIR", tmp_path)
    assert "preperiod_diary" in export_wave1_review.export()
    path = tmp_path / "red_flag_review.json"
    config = json.loads(path.read_text(encoding="utf-8"))
    config["candidates"][0]["enabled"] = True
    path.write_text(json.dumps(config), encoding="utf-8")
    with pytest.raises(ValueError, match="disabled pending review"):
        export_wave1_review.export()


def test_library_sources_and_review_gates():
    from app.intelligence.library import Reading, load_library

    data = yaml.safe_load((CONFIG_DIR / "library.yaml").read_text(encoding="utf-8"))
    items = load_library(data)
    assert 60 <= len(items) <= 80
    assert len({m.question for item in items for m in item.myths}) == 7
    assert all(i.checked_at and i.cautions and i.source_citation.startswith("https://") for i in items)
    assert all(not i.enabled and i.review_status == "pending" for i in items)
    approved = items[0].model_dump() | {"source_status": "clinician_approved", "review_status": "reviewed"}
    for bad in [{}, {"reviewer": "  "}, {"reviewer": "Test"}]:
        with pytest.raises(ValidationError):
            Reading.model_validate(approved | bad)
    with pytest.raises(ValidationError):
        Reading.model_validate(items[0].model_dump() | {"body": "Skip meals"})
    data["entries"].append({"review_status": "draft"})
    assert len(load_library(data)) == len(items)
    data["entries"][0]["source"] = "unknown"
    with pytest.raises(ValueError):
        load_library(data)
