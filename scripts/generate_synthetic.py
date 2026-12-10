"""Generate deterministic, clearly synthetic Bearing ingestion fixtures."""

from __future__ import annotations

import argparse
import csv
import io
import json
import random
from datetime import date, timedelta
from pathlib import Path

VERSION = "1.0"
PERSONAS = {
    "adolescent": {
        "intervals": [42, 35, 51],
        "flow": ["heavy", "medium", "heavy", "light"],
        "pain": [1, 2, 1, 2],
        "night_sweats": [0, 0, 0, 0],
        "sleep_hours": [7.5, 6.0, 7.0, 6.5],
    },
    "reproductive": {
        "intervals": [27, 34, 29, 39, 26, 33, 28, 36, 30, 32],
        "flow": ["medium", "heavy", "medium", "light", "medium", "heavy", "light", "medium", "heavy", "medium", "light"],
        "pain": [2, 3, 1, 2, 3, 2, 1, 3, 2, 1, 2],
        "night_sweats": [0] * 11,
        "sleep_hours": [7.5, 7.0, 6.0, 7.5, 7.0, 6.0, 7.5, 7.0, 7.5, 6.0, 7.0],
    },
    "perimenopause": {
        "intervals": [28, 31, 37, 29, 43, 35, 52, 30, 61, 39],
        "flow": ["medium", "light", "heavy", "medium", "light", "heavy", "medium", "light", "medium", "heavy", "light"],
        "pain": [1, 1, 2, 1, 2, 1, 2, 1, 1, 2, 1],
        "night_sweats": [0, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1],
        "sleep_hours": [7.5, 7.0, 6.0, 7.0, 5.5, 6.0, 7.5, 5.5, 6.0, 7.0, 6.0],
    },
}
START_HEADERS = ["date", "row_id"]


def write_csv(path: Path, rows: list[list[str]], *, delimiter: str = ",", bom: bool = False) -> None:
    stream = io.StringIO(newline="")
    writer = csv.writer(stream, delimiter=delimiter, lineterminator="\n")
    writer.writerows(rows)
    text = stream.getvalue()
    path.write_bytes(("\ufeff" if bom else "").encode("utf-8") + text.encode("utf-8"))


def serialize_persona(root: Path, persona: str, spec: dict, seed: int, as_of: date) -> dict:
    folder = root / persona
    folder.mkdir(parents=True, exist_ok=True)
    starts = [as_of]
    for length in reversed(spec["intervals"]):
        starts.insert(0, starts[0] - timedelta(days=length))
    clean_rows: list[list[str]] = []
    for i, day in enumerate(starts):
        clean_rows.append([day.isoformat(), f"{persona}-start-{i + 1:02d}"])
    write_csv(folder / "clean_truth.csv", [START_HEADERS, *clean_rows])

    manifests = []
    for missing in (0, 30, 50):
        rng = random.Random(f"{seed}:{as_of.isoformat()}:{persona}:{missing}")
        all_indices = list(range(len(starts)))
        shuffled = all_indices[:]
        rng.shuffle(shuffled)
        missing_count = int(len(starts) * missing / 100)
        omitted = set(shuffled[:missing_count])
        entries = []
        for i, row in enumerate(clean_rows):
            entries.append({"row_id": f"{persona}-start-{i + 1:02d}", "truth_index": i,
                            "clean_date": row[0], "omitted": i in omitted,
                            "duplicate_of": None, "date_offset_days": 0})
        visible = [i for i in all_indices if i not in omitted]
        noisy: list[tuple[list[str], str]] = []
        for i in visible:
            offset = rng.randint(-7, 7)
            shifted = starts[i] + timedelta(days=offset)
            date_text = shifted.strftime("%d/%m/%Y") if i % 2 == 0 else shifted.isoformat()
            row = [date_text, f"{persona}-start-{i + 1:02d}"]
            noisy.append((row, f"{persona}-start-{i + 1:02d}"))
            entries[i]["date_offset_days"] = offset
            entries[i]["noisy_date"] = date_text
            entries[i]["uncertainty_days"] = 7
            entries[i]["uncertainty_start"] = (shifted - timedelta(days=7)).isoformat()
            entries[i]["uncertainty_end"] = (shifted + timedelta(days=7)).isoformat()
        dup_count = max(1, round(len(visible) * 0.10)) if visible else 0
        for n in range(dup_count):
            source_index = visible[n % len(visible)]
            duplicate_row = next(row[:] for row, rid in noisy if rid == f"{persona}-start-{source_index + 1:02d}")
            row_id = f"{persona}-duplicate-{n + 1:02d}"
            duplicate_row[1] = row_id
            noisy.append((duplicate_row, row_id))
            entries.append({"row_id": row_id, "truth_index": source_index, "clean_date": clean_rows[source_index][0],
                            "omitted": False, "duplicate_of": f"{persona}-start-{source_index + 1:02d}",
                            "date_offset_days": entries[source_index]["date_offset_days"],
                            "noisy_date": duplicate_row[0]})
        rng.shuffle(noisy)
        bad_rows = [
            (["31/02/2026", f"{persona}-invalid-date"], f"{persona}-invalid-date"),
            ([(as_of + timedelta(days=7)).isoformat(), f"{persona}-future-date"], f"{persona}-future-date"),
            (["", f"{persona}-empty-row"], f"{persona}-empty-row"),
        ]
        noisy.extend(bad_rows)
        entries.extend({"row_id": rid, "truth_index": None, "clean_date": None, "omitted": False,
                        "duplicate_of": None, "date_offset_days": None}
                       for _, rid in bad_rows)
        rng.shuffle(noisy)
        fname = f"noisy_starts_missing_{missing}pct.csv"
        write_csv(folder / fname, [START_HEADERS, *(row for row, _ in noisy)], bom=missing == 30)
        output_rows = {rid: row_number for row_number, (_, rid) in enumerate(noisy, start=2)}
        for entry in entries:
            entry["output_row"] = output_rows.get(entry["row_id"])
        manifests.append({"file": fname, "requested_missing_percent": missing,
                          "actual_omitted_starts": len(omitted), "total_truth_starts": len(starts),
                          "date_order_recommendation": "day_first", "rows": entries})

    # Daily flow and wide symptom examples exercise separate CSV input shapes.
    daily = [["date", "flow"]]
    for i, start in enumerate(starts[:2]):
        levels = ["spotting", "light", "medium", "none", "light"]
        for offset, level in enumerate(levels):
            daily.append([(start + timedelta(days=offset)).strftime("%d/%m/%Y"), level])
    write_csv(folder / "daily_flow.csv", daily, delimiter=";", bom=True)
    wide = [["date", "pain", "night_sweats", "sleep_hours"]]
    for i, start in enumerate(starts):
        wide.append([start.isoformat(), str(spec["pain"][i]), str(spec["night_sweats"][i]), str(spec["sleep_hours"][i])])
    write_csv(folder / "wide_symptoms.csv", wide, delimiter="\t")

    return {
        "persona": persona,
        "clean_truth_file": "clean_truth.csv",
        "noise_fixtures": manifests,
        "additional_shapes": ["daily_flow.csv", "wide_symptoms.csv"],
        "start_dates": [day.isoformat() for day in starts],
        "intervals_days": spec["intervals"],
    }


def generate(output: Path, seed: int, as_of: date) -> None:
    output.mkdir(parents=True, exist_ok=True)
    manifest = {
        "label": "SYNTHETIC - invented engineering fixtures; not patient data or clinical evidence",
        "generator_version": VERSION,
        "seed": seed,
        "as_of_date": as_of.isoformat(),
        "parameter_review_status": "pending; blueprint-derived illustrative values, not verified population estimates",
        "date_range": None,
        "personas": [],
    }
    all_dates = []
    for persona, spec in PERSONAS.items():
        record = serialize_persona(output, persona, spec, seed, as_of)
        manifest["personas"].append(record)
        all_dates.extend(record["start_dates"])
    manifest["date_range"] = {"first": min(all_dates), "last": max(all_dates)}
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--as-of", type=date.fromisoformat, default=date(2026, 12, 1))
    parser.add_argument("--output", type=Path, default=Path("data/synthetic"))
    args = parser.parse_args()
    generate(args.output, args.seed, args.as_of)


if __name__ == "__main__":
    main()
