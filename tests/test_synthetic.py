import csv
import json
from datetime import date
from pathlib import Path

from scripts.generate_synthetic import generate


def outputs(folder):
    return {
        file.relative_to(folder): file.read_bytes()
        for file in folder.rglob("*")
        if file.suffix in {".csv", ".json"}
    }


def test_seeded_fixture_regeneration_matches_reference_and_manifest(tmp_path):
    first = tmp_path / "first"
    second = tmp_path / "second"
    for folder in (first, second):
        generate(folder, 42, date(2026, 12, 1))
    generated = outputs(first)
    assert generated == outputs(second)
    reference_dir = Path(__file__).resolve().parent.parent / "data" / "synthetic"
    reference = outputs(reference_dir)
    # Git's checkout line-ending configuration can differ from the generator's.
    assert {key: value.replace(b"\r\n", b"\n") for key, value in generated.items()} == {
        key: value.replace(b"\r\n", b"\n") for key, value in reference.items()
    }

    manifest = json.loads((first / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["seed"] == 42 and manifest["as_of_date"] == "2026-12-01"
    assert "SYNTHETIC" in manifest["label"]
    assert "pending" in manifest["parameter_review_status"]
    expected_counts = {"adolescent": 4, "reproductive": 11, "perimenopause": 11}
    assert {record["persona"] for record in manifest["personas"]} == expected_counts.keys()
    for record in manifest["personas"]:
        persona = record["persona"]
        assert len(record["start_dates"]) == expected_counts[persona]
        assert {noise["requested_missing_percent"] for noise in record["noise_fixtures"]} == {0, 30, 50}
        for noise in record["noise_fixtures"]:
            with (first / persona / noise["file"]).open(encoding="utf-8-sig", newline="") as stream:
                rows = list(csv.DictReader(stream))
            known = {item["row_id"]: item for item in noise["rows"]}
            omitted = {item["row_id"] for item in noise["rows"] if item["omitted"]}
            assert len(omitted) == noise["actual_omitted_starts"]
            assert len(omitted) == expected_counts[persona] * noise["requested_missing_percent"] // 100
            assert {row["row_id"] for row in rows} == known.keys() - omitted
            for row_number, row in enumerate(rows, start=2):
                item = known[row["row_id"]]
                assert item["output_row"] == row_number
                if item["duplicate_of"]:
                    original = known[item["duplicate_of"]]
                    assert item["noisy_date"] == original["noisy_date"]
                    assert item["truth_index"] == original["truth_index"]
                if item["date_offset_days"] is not None:
                    assert abs(item["date_offset_days"]) <= 7
