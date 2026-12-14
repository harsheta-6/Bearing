"""Load and validate isolated, pending simulation content."""

import json
from dataclasses import dataclass
from pathlib import Path

import yaml

from app.intelligence.claim_ledger import check_ledger
from app.intelligence.library import Reading, load_library
from app.intelligence.reading_graph import ReadingNode, compile_graph
from app.intelligence.features import feature_config_digest
from app.intelligence.model import ModelArtifact, digest
from app.intelligence.models import DemoKnowledgeBase, DemoRules, EvidenceSource, EvidenceSources


@dataclass(frozen=True)
class IntelligenceConfig:
    quality: dict
    sources: dict[str, EvidenceSource]
    rules: DemoRules
    knowledge: DemoKnowledgeBase
    library: list[Reading]
    reading_graph: tuple[ReadingNode, ...]
    model: ModelArtifact
    ordinary_digest: str
    demo_digest: str


def load_intelligence_config(folder: Path, foundation: dict) -> IntelligenceConfig:
    registry = EvidenceSources.model_validate(_yaml(folder, "evidence_sources"))
    sources = {item.id: item for item in registry.sources}
    if len(sources) != len(registry.sources):
        raise ValueError("evidence source IDs must be unique")

    rules = DemoRules.model_validate(_yaml(folder, "demo_rules"))
    if len({item.id for item in rules.rules}) != len(rules.rules):
        raise ValueError("demo rule IDs must be unique")
    for item in rules.rules:
        if item.source_id is not None and item.source_id not in sources:
            raise ValueError(f"unknown evidence source {item.source_id}")

    library_catalog = _yaml(folder, "library")
    ledger = json.loads((folder / "claim_ledger.json").read_text(encoding="utf-8"))
    check_ledger(library_catalog, ledger)
    library = load_library(library_catalog)
    raw_knowledge = _yaml(folder, "demo_kb")
    knowledge = DemoKnowledgeBase.model_validate(
        raw_knowledge | {"entries": [_attach_source(item, sources) for item in raw_knowledge["entries"]]},
    )
    if len({item.id for item in knowledge.entries}) != len(knowledge.entries):
        raise ValueError("demo knowledge IDs must be unique")
    artifact = ModelArtifact.model_validate_json((folder / "demo_model.json").read_text(encoding="utf-8"))
    expected = feature_config_digest(foundation["quality"])
    if artifact.training_config_digest != expected:
        raise ValueError("demo model feature configuration differs from its training configuration")

    ordinary_digest = digest({"foundation": foundation, "feature_config_digest": expected})
    demo_digest = digest({
        "ordinary_digest": ordinary_digest, "sources": registry.model_dump(mode="json"),
        "rules": rules.model_dump(mode="json"), "knowledge": knowledge.model_dump(mode="json"),
        "library": [item.model_dump(mode="json") for item in library],
        "model_digest": artifact.artifact_digest,
    })
    return IntelligenceConfig(foundation["quality"], sources, rules, knowledge, library, compile_graph(library, ledger), artifact,
                              ordinary_digest, demo_digest)


def _yaml(folder: Path, filename: str) -> dict:
    with (folder / f"{filename}.yaml").open(encoding="utf-8") as stream:
        return yaml.safe_load(stream)


def _attach_source(item: dict, sources: dict[str, EvidenceSource]) -> dict:
    source_id = item.get("source_id")
    if source_id not in sources or "source_citation" in item:
        raise ValueError(f"use a registered source_id for knowledge entry {item.get('id')}")
    return item | {"source_citation": str(sources[source_id].url)}
