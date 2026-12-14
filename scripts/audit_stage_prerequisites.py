"""Retrospective diagnostic for the frozen synthetic model."""

import json
from pathlib import Path
from random import Random
from statistics import fmean

from app.config import CONFIG_DIR, load_foundation_config
from app.intelligence.config import load_intelligence_config
from scripts.evaluate_demo import bins, brier, score_holdout, stress


def metrics(rows):
    positive = [row.model for row in rows if row.label == 1]
    negative = [row.model for row in rows if row.label == 0]
    auc = fmean((p > n) + 0.5 * (p == n) for p in positive for n in negative)
    reliability = list(bins(rows, "model"))
    error = sum(count * abs(predicted - observed)
                for _, count, predicted, observed in reliability) / len(rows)
    return {
        "records": len(rows),
        "brier_model": brier(rows),
        "brier_age_prior": brier(rows, "baseline"),
        "brier_constant_half": fmean((0.5 - row.label) ** 2 for row in rows),
        "auc": auc,
        "five_bin_calibration_error": error,
        "reliability_bins": reliability,
        "prior_only": sum(row.prior_only for row in rows),
        "low_confidence": sum(row.low for row in rows),
    }


def paired_interval(rows):
    differences = [(row.model - row.label) ** 2 - (row.baseline - row.label) ** 2
                   for row in rows]
    rng = Random(1428)
    draws = sorted(fmean(rng.choices(differences, k=len(differences))) for _ in range(10_000))
    return [draws[250], draws[9749]]


def main():
    config = load_intelligence_config(CONFIG_DIR, load_foundation_config())
    scores = score_holdout(config)
    pill_masked, local_abstained, pcos_sample_stage, total = stress(config)
    results = {
        "scope": "Retrospective synthetic diagnostics",
        "model_sha256": config.model.artifact_digest,
        "release_evidence": "Pending independent validation and qualified review",
        "by_missing_starts_percent": {count * 10: metrics(rows) for count, rows in scores.items()},
        "full_history_paired_brier_difference_95pct_ci": paired_interval(scores[0]),
        "hormonal_cases_with_masked_cycle_effects_and_low_confidence": pill_masked,
        "local_profiles_without_stage_plan_or_alert": local_abstained,
        "pcos_sample_stage": pcos_sample_stage,
        "stress_records": total,
    }
    output = Path("tmp/bearing-stage-diagnostic.json")
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(output)


if __name__ == "__main__":
    main()
