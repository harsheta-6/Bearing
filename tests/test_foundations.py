import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import load_foundation_config
from app.contracts import CONTRACTS, InferenceOutput
from app.main import create_app


def test_shell_and_schema_routes(tmp_path):
    with TestClient(create_app(tmp_path / "bearing.db")) as client:
        assert client.get("/health").json()["project"] == "Bearing"
        assert "Not a medical device" in client.get("/").text
        index = client.get("/api/contracts").json()
        assert index["contract_version"] == "1.0.0"
        assert len(index["contracts"]) == 11
        for name, url in index["contracts"].items():
            assert client.get(url).json() == CONTRACTS[name].model_json_schema()
        assert client.get("/api/contracts/missing").status_code == 404
        assert client.post("/api/contracts/event", json={}).status_code == 405


def test_exported_schemas_match_authoritative_models():
    root = Path(__file__).resolve().parent.parent / "schemas"
    assert {p.stem.removesuffix(".schema") for p in root.glob("*.json")} == set(CONTRACTS)
    for name, model in CONTRACTS.items():
        assert json.loads((root / f"{name}.schema.json").read_text()) == model.model_json_schema()


def test_clinical_placeholders_remain_inactive():
    config = load_foundation_config()
    assert config["rules"]["rules"] == []
    prior = config["priors"]["age_prior_perimenopause"]
    assert prior["enabled"] is False
    assert prior["review_status"] == "pending"
    assert prior["points"] == []
    assert set(config["quality"]["quality_weights"]) == {
        "logged_same_day", "logged_late", "imported", "extracted_text", "recalled"
    }


def output(**updates):
    values = dict(
        status="estimated", stage_probs={"reproductive": 0.6, "perimenopause": 0.4},
        top_stage="reproductive", confidence="low", maturity="L0",
        contributions=[], confounders_applied=[], what_would_help=[],
        model_version="test-only", limitations=["Synthetic contract test; not clinical inference."],
    )
    return values | updates


@pytest.mark.parametrize("updates", [
    {"stage_probs": {"reproductive": 0.9, "perimenopause": 0.4}},
    {"top_stage": "perimenopause"},
    {"confidence": "high"},
    {"status": "out_of_scope", "gate_reason": "test gate"},
    {"unexpected_field": True},
])
def test_invalid_inference_outputs_are_rejected(updates):
    with pytest.raises(ValidationError):
        InferenceOutput(**output(**updates))


@pytest.mark.parametrize("status", ["out_of_scope", "urgent_interrupt", "insufficient_data"])
def test_abstention_has_no_fabricated_estimate(status):
    result = InferenceOutput(**output(
        status=status, stage_probs={}, top_stage=None, confidence=None,
        gate_reason="Contract fixture: no eligible estimate.",
    ))
    assert result.top_stage is None
    assert result.stage_probs == {}


def test_low_maturity_prior_contract_is_supported():
    assert InferenceOutput(**output()).confidence == "low"
