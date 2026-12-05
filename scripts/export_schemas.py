"""Export contracts for review. Run from repo root: python -m scripts.export_schemas."""

import json
from pathlib import Path

from app.contracts import CONTRACTS


def export():
    destination = Path(__file__).resolve().parent.parent / "schemas"
    destination.mkdir(exist_ok=True)
    for name, model in CONTRACTS.items():
        (destination / f"{name}.schema.json").write_text(
            json.dumps(model.model_json_schema(), indent=2) + "\n", encoding="utf-8"
        )


if __name__ == "__main__":
    export()
