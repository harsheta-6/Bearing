"""Load repository config; reject accidentally activated clinical placeholders."""

from pathlib import Path

import yaml

CONFIG_DIR = Path(__file__).resolve().parent.parent / "config"


def load_foundation_config(config_dir: Path = CONFIG_DIR) -> dict:
    result = {}
    for name in ("rules", "priors", "quality"):
        with (config_dir / f"{name}.yaml").open(encoding="utf-8") as stream:
            result[name] = yaml.safe_load(stream)
    prior = result["priors"]["age_prior_perimenopause"]
    if result["rules"]["rules"] or prior["enabled"] or prior["points"]:
        raise ValueError("Ordinary clinical configuration must remain inactive without qualified review")
    return result
