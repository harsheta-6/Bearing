"""Generate the Wave 1 reviewer worksheet from the evidence catalog."""

import argparse
import csv
import io
import json
from pathlib import Path

import yaml

from app.config import CONFIG_DIR
from app.intelligence.claim_ledger import check_ledger, secure_source
from app.intelligence.library import load_library

TARGET = Path("docs/wave1-review.csv")
TOPICS = {
    "heavy": "Heavy bleeding and iron", "iron": "Heavy bleeding and iron",
    "cramps": "Period pain", "irregular": "Irregular, long or missed cycles",
    "care": "Irregular, long or missed cycles", "pcos": "Declared PCOS",
    "preperiod_diary": "Premenstrual symptom diary",
    "sleep": "Sleep", "fatigue": "Fatigue", "stress": "Mood and stress",
    "sweats": "Midlife symptoms", "bone": "Midlife symptoms",
    "hormonal_bleeding": "Hormonal contraception", "copper_bleeding": "Copper IUD",
}
SOURCE_SECTIONS = {
    "heavy_impact_diary": "NICE NG88 · Impact on quality of life and history",
    "cramps_impact_diary": "NHS · Symptoms of period pain and seeking care",
    "cycle_change_diary": "NHS · Causes of missed or late periods",
    "pcos_cycle_conversation": "International PCOS guideline · Irregular cycles and ovulatory dysfunction",
    "preperiod_diary": "NHS · Things you can do to help with PMS",
    "sleep_energy_diary": "CDC · Sleep quality",
    "midlife_symptom_diary": "NHS · Common symptoms and bleeding before and after menopause",
    "hormonal_bleeding_diary": "CDC U.S. SPR · Bleeding irregularities during use of hormonal methods",
    "copper_bleeding_diary": "CDC U.S. SPR · Bleeding irregularities with Cu-IUD use",
}


def export():
    catalog = yaml.safe_load((CONFIG_DIR / "library.yaml").read_text(encoding="utf-8-sig"))
    ledger = json.loads((CONFIG_DIR / "claim_ledger.json").read_text(encoding="utf-8"))
    check_ledger(catalog, ledger)
    red_flags = json.loads((CONFIG_DIR / "red_flag_review.json").read_text(encoding="utf-8"))
    if red_flags["version"] != 1:
        raise ValueError("Unknown red-flag review format")
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow([
        "ID", "Topic", "Kind", "Draft wording", "Matching and population", "Source URLs", "Source section",
        "Evidence strength", "Evidence detail or review question", "Claim fingerprint", "Status",
        "Decision", "Required changes", "Reviewer", "Role", "Review date",
    ])
    for card in load_library(catalog):
        signal = next(iter(card.symptom_triggers), None)
        if signal not in TOPICS:
            continue
        claim = ledger["claims"][card.id]
        sources = [ledger["sources"][key]["url"] for key in claim["source_ids"]]
        notes = [card.rationale, *card.cautions]
        if card.evidence:
            notes.extend([card.evidence.finding, card.evidence.limitation])
        writer.writerow([
            card.id, TOPICS[signal], "Education",
            f"{card.title} | {card.body}",
            f"{signal}; ages {card.min_age}–{card.max_age}" if card.max_age else f"{signal}; ages {card.min_age}+",
            " | ".join(sources), claim["section"] or SOURCE_SECTIONS.get(card.id, ""), card.evidence_level, " | ".join(notes),
            claim["content_sha256"], card.source_status, "", "", "", "", "",
        ])
    for myth in catalog["myths"]:
        claim = ledger["myth_claims"][myth["question"]]
        writer.writerow([
            "myth-" + claim["content_sha256"][:12], "Myth checks", "Education", myth["question"] + " | " + myth["answer"],
            "Linked catalog entries: " + ", ".join(myth["links"]),
            " | ".join(ledger["sources"][key]["url"] for key in claim["source_ids"]), "", myth["strength"], "",
            claim["content_sha256"], claim["status"], "", "", "", "", "",
        ])
    seen = set()
    for candidate in red_flags["candidates"]:
        if candidate["id"] in seen or candidate["enabled"] is not False or candidate["status"] != "awaiting_review":
            raise ValueError("Red-flag candidates must be unique and disabled pending review")
        secure_source(candidate["source"])
        seen.add(candidate["id"])
        writer.writerow([
            candidate["id"], candidate["topic"], "Red-flag candidate", "", "No executable predicate",
            candidate["source"], "", "", candidate["review_question"], "", "Disabled pending review",
            "", "", "", "", "",
        ])
    return output.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    expected = export()
    if args.check:
        if TARGET.read_text(encoding="utf-8-sig") != expected:
            raise SystemExit("The clinical review worksheet is out of date.")
    else:
        TARGET.write_text(expected, encoding="utf-8-sig", newline="\n")
