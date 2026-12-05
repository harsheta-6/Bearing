"""Load repository config; reject accidentally activated clinical placeholders."""

from pathlib import Path

import yaml

CONFIG_DIR = Path(__file__).resolve().parent.parent / "config"


def load_foundation_config() -> dict:
    result = {}
    for name in ("rules", "priors", "quality"):
        with (CONFIG_DIR / f"{name}.yaml").open(encoding="utf-8") as stream:
            result[name] = yaml.safe_load(stream)
    if result["rules"]["rules"] or result["priors"]["age_prior_perimenopause"]["points"]:
        raise ValueError("Phase 0 clinical configuration must remain inactive")
    return result
