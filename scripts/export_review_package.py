"""Export a spreadsheet-ready catalog for independent clinical review."""

import argparse
import csv
from pathlib import Path

import yaml

from app.config import CONFIG_DIR
from app.intelligence.library import load_library
from app.intelligence.meal_preview import sample_meals


def export(output: Path, plan: Path) -> int:
    def config(name):
        return yaml.safe_load((CONFIG_DIR / f"{name}.yaml").read_text(encoding="utf-8"))

    catalog = config("library")
    sources = {item["id"]: item["url"] for item in config("evidence_sources")["sources"]}
    rows = []

    def add(item, kind, wording, source, location):
        rows.append([item, kind, wording, source, location, "Awaiting review", "", "", "", "", ""])

    for item in load_library(catalog):
        wording = [item.title, item.body, item.rationale, *item.cautions]
        if item.evidence:
            wording.extend((item.evidence.title, item.evidence.section,
                            item.evidence.finding, item.evidence.limitation))
        add(item.id, "Library entry",
            " | ".join(wording),
            " | ".join(str(link) for link in (item.source_citation, item.additional_source) if link),
            "This week / Why this?")
    meals = sample_meals("hero", config("quality"), exclude_soy=False)
    for index, meal in enumerate(meals.meals + meals.swaps, 1):
        portions = ", ".join(f"{cups:g} cup {name}" for name, cups in meal.ingredients.items())
        add(f"sample_meal_{index}", "Recipe preview", f"{meal.title} | {portions}",
            "Author-created recipe portions. Verify food composition separately.", "Sample / This week")

    teens = sample_meals("adolescent", config("quality"), exclude_soy=True)
    for group, preview in (("adult", meals), ("adolescent", teens)):
        for index, item in enumerate(preview.movement, 1):
            add(f"sample_movement_{group}_{index}", "Movement preview", item, preview.movement_source,
                "Sample / This week / Movement examples")
    for index, myth in enumerate(catalog["myths"], 1):
        add(f"myth_{index}", "Myth check", f"{myth['question']} {myth['answer']}",
            " | ".join(filter(None, [myth["url"], myth.get("additional")])), "Myth checks")
    for item in config("demo_rules")["rules"]:
        add(item["id"], "Test fixture", f"{item['predicate']} | {item['level']} | {item['message']}",
            sources.get(item.get("source_id"), ""), "Automated sample rule tests")
    for name, wording in [("adolescent_band", "21 to 45 days"), ("adult_band", "24 to 38 days")]:
        add(name, "Age band", wording, "Source confirmation requested", "Cycle strip (illustrative)")
    add("gap_threshold", "Software threshold",
        str(config("quality")["gap_review"]["threshold_days"]) + " days",
        "Engineering setting", "Cycle strip / possible missing period")
    text = plan.read_text(encoding="utf-8-sig")
    if "## 4. Coverage plan" in text and "## 7. Local LLM" in text:
        section = text[text.index("## 4. Coverage plan"):text.index("## 7. Local LLM")]
        proposals = [line for line in section.splitlines()
                     if line.startswith(("| 1 (", "| 2 |", "| 3 |", "| Out of scope |",
                                         "1. Ingredient", "2. Recipes", "3. Allergens", "4. Targets",
                                         "5. Seven-day", "6. Gates", "**Movement:**", "**Outcome loop:**"))]
    else:
        section = text[text.index("### 5.2"):text.index("### 5.7")]
        proposals = [line for line in section.splitlines()
                     if line.startswith(("|", "- ")) and not line.startswith("|---")]
    for index, line in enumerate(proposals, 1):
        add(f"planned_food_activity_{index}", "Proposed guidance", line.strip("| ").replace(" | ", " / "),
            "Roadmap proposal. Verify primary guidance before approval.", "Future guidance")
    for index, wording in enumerate([
        "Soaking a pad or tampon every hour for several hours",
        "Fainting or severe dizziness with bleeding", "Sudden severe pelvic pain",
        "Bleeding after twelve months without periods", "Signs of a crisis",
        "Experimental stage estimate thresholds and wording",
    ], 1):
        add(f"proposed_gate_{index}", "Proposed threshold", wording,
            "Refinement plan. Confirm primary source and decision wording.", "Future clinical workflows")
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["ID", "Kind", "Wording and cautions", "Source", "Location", "Status",
                         "Decision", "Required changes", "Reviewer name", "Reviewer role", "Review date"])
        writer.writerows(rows)
    return len(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("tmp/bearing-clinical-review.csv"))
    args = parser.parse_args()
    print(f"Exported {export(args.output, args.plan)} review rows to {args.output}")
