"""Check the local advice ledger against its authored catalog."""

import argparse
import json

import yaml

from app.config import CONFIG_DIR
from app.intelligence.claim_ledger import check_ledger, ledger_for


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Regenerate the ledger. This does not grant review approval.")
    args = parser.parse_args()
    catalog = yaml.safe_load((CONFIG_DIR / "library.yaml").read_text(encoding="utf-8"))
    target = CONFIG_DIR / "claim_ledger.json"
    if args.write:
        target.write_text(json.dumps(ledger_for(catalog), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    check_ledger(catalog, json.loads(target.read_text(encoding="utf-8")))
    print("Claim ledger matches the educational catalog.")
