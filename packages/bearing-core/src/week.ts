import { evidenceRegistry } from "./catalog.ts";
import type { matchReading } from "./reading.ts";

export type ReadingCard = ReturnType<typeof matchReading>[number];
export type WeekContext = {
  diet?: "vegan" | "vegetarian" | "omnivore" | "not_provided";
  pcos?: "declared" | "none" | "not_provided";
  contraception?: "hormonal" | "copper_iud" | "none" | "not_provided";
};
export type ContextQuestion = "diet" | "pcos" | "contraception";

interface Claim {
  source_ids: string[];
  content_sha256: string;
  source_checked: string;
  status: string;
}

export function evidenceFor(id: string, myth = false) {
  const claims: Record<string, Claim> = myth ? evidenceRegistry.myth_claims : evidenceRegistry.claims;
  const registry: Record<string, { url: string; host: string }> = evidenceRegistry.sources;
  if (!Object.hasOwn(claims, id)) return;
  const claim = claims[id];
  const sources = claim.source_ids.map(key => registry[key]);
  if (!sources.length || sources.some(source => !source?.url.startsWith("https://"))) return;
  return { ...claim, sources };
}

export function nextContextQuestion(cards: readonly ReadingCard[], context: WeekContext, age: number): ContextQuestion | undefined {
  if (cards.some(card => card.id === "care")) return;
  if (context.diet === undefined && cards.some(card => card.category === "food" && card.matched_because)) return "diet";
  if (context.pcos === undefined && age >= 18 && cards.some(card =>
    card.symptom_triggers.some(signal => signal === "irregular") && card.matched_because)) return "pcos";
  if (context.contraception === undefined && age >= 18 && cards.some(card =>
    card.matched_because && card.symptom_triggers.some(signal => ["heavy", "iron", "irregular"].includes(signal)))) {
    return "contraception";
  }
}
