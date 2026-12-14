"""Compile the catalog into decision nodes for local education."""

from dataclasses import dataclass

from app.intelligence.library import Reading


TOPIC_PRIORITY = ("iron", "cramps", "sweats", "pcos", "heavy", "stress", "sleep", "bone", "fatigue", "training")


@dataclass(frozen=True)
class ReadingNode:
    reading: Reading
    signal: str | None
    min_age: int
    max_age: int | None
    diets: tuple[str, ...]
    source_ids: tuple[str, ...]

    def applies(self, signals: set[str], age: int, diet: str | None) -> bool:
        if "care" in signals and self.reading.id != "care":
            return False
        return (
            self.min_age <= age <= (self.max_age or age)
            and (age >= 18 or self.reading.adolescent_safe)
            and (not self.diets or (diet or "vegan") in self.diets)
            and (self.signal is None or self.signal in signals)
        )


def compile_graph(readings: list[Reading], ledger: dict) -> tuple[ReadingNode, ...]:
    nodes = [
        ReadingNode(
            reading=item, signal=next(iter(item.symptom_triggers), None),
            min_age=item.min_age, max_age=item.max_age, diets=tuple(item.dietary_tags),
            source_ids=tuple(ledger["claims"][item.id]["source_ids"]),
        )
        for item in readings
    ]
    return tuple(sorted(nodes, key=lambda node: (
        TOPIC_PRIORITY.index(node.signal) if node.signal in TOPIC_PRIORITY else len(TOPIC_PRIORITY),
        node.reading.id not in {"gentle_period_movement", "regular_strength", "cool_room"},
        len(node.reading.stage_tags),
    )))
