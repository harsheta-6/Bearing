"""Fixed-offset logistic score and its reproducible artifact contract."""

import hashlib
import json
import math
from typing import Annotated, Literal

from pydantic import Field, model_validator

from app.contracts import Contract

CYCLE_FEATURES = ("cycle_variability", "recurrent_cycle_shift", "confirmed_long_interval")
SYMPTOM_FEATURES = ("vasomotor_signal", "sleep_disruption_signal")
MODEL_FEATURES = CYCLE_FEATURES + SYMPTOM_FEATURES


def digest(value: object) -> str:
    payload = json.dumps(value, sort_keys=True, separators=(",", ":"), default=str, allow_nan=False)
    return hashlib.sha256(payload.encode()).hexdigest()


def sigmoid(log_odds: float) -> float:
    if log_odds >= 0:
        return 1.0 / (1.0 + math.exp(-log_odds))
    odds = math.exp(log_odds)
    return odds / (1.0 + odds)


class AgeBand(Contract):
    min_age: int = Field(ge=18)
    max_age: int | None
    training_positive: int = Field(gt=0)
    training_negative: int = Field(gt=0)
    log_odds_offset: float

    @model_validator(mode="after")
    def empirical_artificial_offset(self):
        expected = math.log(self.training_positive / self.training_negative)
        if not math.isclose(self.log_odds_offset, expected, abs_tol=1e-12):
            raise ValueError("fixed age offset must match the invented training composition")
        if self.max_age is not None and self.max_age < self.min_age:
            raise ValueError("age band maximum must not precede its minimum")
        return self


class TrainingSplit(Contract):
    train_ids: list[str] = Field(min_length=1)
    holdout_ids: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def disjoint_people(self):
        train, holdout = set(self.train_ids), set(self.holdout_ids)
        if train & holdout or len(train) != len(self.train_ids) or len(holdout) != len(self.holdout_ids):
            raise ValueError("training and holdout IDs must be unique and disjoint")
        return self


class TrainingObjective(Contract):
    name: Literal["mean_binary_cross_entropy_plus_l2"]
    intercept_fitted: Literal[False]
    coefficient_constraint: Literal["nonnegative"]
    iterations: int = Field(gt=0)
    learning_rate: float = Field(gt=0)
    l2: float = Field(gt=0)
    initial_train_loss: float = Field(ge=0)
    fitted_train_loss: float = Field(ge=0)
    holdout_log_loss: float = Field(ge=0)


class ModelArtifact(Contract):
    version: str
    synthetic: Literal[True]
    generator_version: str
    seed: int
    split: TrainingSplit
    training_config_digest: str = Field(pattern=r"^[0-9a-f]{64}$")
    age_bands: list[AgeBand] = Field(min_length=1)
    coefficients: dict[str, Annotated[float, Field(ge=0)]]
    objective: TrainingObjective
    artifact_digest: str = Field(pattern=r"^[0-9a-f]{64}$")

    @model_validator(mode="after")
    def verify_model(self):
        if self.coefficients.keys() != set(MODEL_FEATURES):
            raise ValueError("model coefficients must match the runtime feature names")
        if self.age_bands[0].min_age != 18 or self.age_bands[-1].max_age is not None:
            raise ValueError("the first and last bands must cover the adult demo domain")
        for since, until in zip(self.age_bands, self.age_bands[1:]):
            if since.max_age is None or since.max_age + 1 != until.min_age:
                raise ValueError("age bands must be contiguous")
        if sum(band.training_positive + band.training_negative for band in self.age_bands) != len(
            self.split.train_ids
        ):
            raise ValueError("age band counts must agree with the training split")
        if self.objective.fitted_train_loss >= self.objective.initial_train_loss:
            raise ValueError("fitting must improve the recorded objective")
        if self.artifact_digest != digest(self.model_dump(mode="json", exclude={"artifact_digest"})):
            raise ValueError("model artifact digest mismatch")
        return self

    def offset_for(self, age: int) -> float:
        return next(
            band.log_odds_offset for band in self.age_bands
            if band.min_age <= age and (band.max_age is None or age <= band.max_age)
        )
