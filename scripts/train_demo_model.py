"""Fit and export a fixed-offset logistic model on invented people."""

import argparse
import json
import math
import random
from datetime import UTC, datetime, time
from pathlib import Path

from app.config import CONFIG_DIR, load_foundation_config
from app.intelligence.features import build_features, feature_config_digest
from app.intelligence.invented import DEMO_DATE, invented_history
from app.intelligence.model import MODEL_FEATURES, ModelArtifact, digest, sigmoid

GENERATOR_VERSION = "invented-trajectories-1"
MODEL_VERSION = "bearing-demo-1"
DEFAULT_SEED = 42
ITERATIONS = 900
LEARNING_RATE = 0.5
L2 = 0.025
# Authored positive counts per band, before a balanced holdout.
PEOPLE_PER_BAND = 40
HOLDOUT_PER_LABEL = 4
AGE_BANDS = ((18, 34, 7), (35, 39, 10), (40, 44, 15), (45, 49, 22), (50, None, 28))


def population(seed: int, quality: dict):
    """Recreate the same people and assignment for fitting and paired stress tests."""
    rng = random.Random(seed)
    train, holdout, bands = [], [], []
    for minimum, maximum, positives in AGE_BANDS:
        negatives = PEOPLE_PER_BAND - positives
        training_positive = positives - HOLDOUT_PER_LABEL
        training_negative = negatives - HOLDOUT_PER_LABEL
        offset = math.log(training_positive / training_negative)
        bands.append({
            "min_age": minimum, "max_age": maximum, "training_positive": training_positive,
            "training_negative": training_negative, "log_odds_offset": offset,
        })
        for label, count in ((0, negatives), (1, positives)):
            held_out = set(rng.sample(range(count), HOLDOUT_PER_LABEL))
            for index in range(count):
                person = f"invented-{minimum}-{label}-{index:02d}"
                age = rng.randint(minimum, maximum or 58)
                intervals, symptoms = _trajectory(rng, label)
                history = invented_history(person, age, intervals, symptoms, quality)
                row = (person, label, offset, history)
                (holdout if index in held_out else train).append(row)
    return train, holdout, bands


def _rows(seed: int, quality: dict):
    timestamp = datetime.combine(DEMO_DATE, time(12), UTC)

    def transform(row):
        person, label, offset, history = row
        features = build_features(
            history.user, history.contexts, history.events, history.gaps,
            DEMO_DATE, timestamp, quality, "training",
        )
        return person, label, offset, tuple(features.adjusted[name] for name in MODEL_FEATURES)

    train, holdout, bands = population(seed, quality)
    return list(map(transform, train)), list(map(transform, holdout)), bands


def _trajectory(rng: random.Random, label: int):
    # The generator intentionally gives the invented labels overlapping feature distributions.
    variability = rng.uniform(2.0, 6.0) + 1.5 * label
    mean = rng.uniform(26.0, 35.0)
    lengths = [max(16, min(50, round(rng.gauss(mean, variability)))) for _ in range(10)]
    if rng.random() < (0.22 + 0.58 * label):
        index = rng.randrange(7)
        lengths[index:index + 3] = [round(mean) - 6, round(mean) + 6, round(mean) - 6]
    if rng.random() < (0.15 + 0.52 * label):
        lengths[rng.randrange(10)] = rng.randint(61, 83)
    symptoms = []
    for name, baseline, extra in (("night_sweats", 4, 5), ("poor_sleep", 3, 4)):
        count = rng.randint(0, baseline)
        if label:
            count += rng.randint(1, extra)
        symptoms.extend((ago, name, rng.randint(2, 5)) for ago in rng.sample(range(28), count))
    return tuple(lengths), tuple(symptoms)


def _loss(rows, coefficients, regularization):
    total = 0.0
    for _, label, offset, values in rows:
        score = offset + sum(weight * value for weight, value in zip(coefficients, values))
        total += max(score, 0.0) + math.log1p(math.exp(-abs(score))) - label * score
    return total / len(rows) + regularization * sum(weight ** 2 for weight in coefficients) / 2.0


def train_model(seed: int, quality: dict) -> ModelArtifact:
    train, holdout, bands = _rows(seed, quality)
    coefficients = [0.0] * len(MODEL_FEATURES)
    initial_loss = _loss(train, coefficients, L2)
    for _ in range(ITERATIONS):
        gradients = [0.0] * len(coefficients)
        for _, label, offset, values in train:
            error = sigmoid(offset + sum(weight * value for weight, value in zip(coefficients, values))) - label
            for index, value in enumerate(values):
                gradients[index] += error * value
        coefficients = [
            max(0.0, weight - LEARNING_RATE * (gradient / len(train) + L2 * weight))
            for weight, gradient in zip(coefficients, gradients)
        ]
    artifact = {
        "version": MODEL_VERSION, "synthetic": True, "generator_version": GENERATOR_VERSION, "seed": seed,
        "split": {"train_ids": [row[0] for row in train], "holdout_ids": [row[0] for row in holdout]},
        "training_config_digest": feature_config_digest(quality),
        "age_bands": bands,
        "coefficients": dict(zip(MODEL_FEATURES, coefficients)),
        "objective": {
            "name": "mean_binary_cross_entropy_plus_l2", "intercept_fitted": False,
            "coefficient_constraint": "nonnegative",
            "iterations": ITERATIONS, "learning_rate": LEARNING_RATE, "l2": L2,
            "initial_train_loss": initial_loss, "fitted_train_loss": _loss(train, coefficients, L2),
            "holdout_log_loss": _loss(holdout, coefficients, 0.0),
        },
    }
    return ModelArtifact.model_validate(artifact | {"artifact_digest": digest(artifact)})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--output", type=Path, default=CONFIG_DIR / "demo_model.json")
    args = parser.parse_args()
    artifact = train_model(args.seed, load_foundation_config()["quality"])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(artifact.model_dump(mode="json"), indent=2, sort_keys=True) + "\n",
        encoding="utf-8", newline="\n",
    )


if __name__ == "__main__":
    main()
