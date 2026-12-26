import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { evidenceFor, matchReading, previewMeals, previewMovement } from "../src/index.ts";

const today = "2026-12-14";
const userId = "00000000-0000-0000-0000-000000000001";
const settings = { userId, today, gapThreshold: 45 };
const record = (type, day, payload_json, id = day + "-" + type, source = "logged_late", date_uncertainty_days = 0) =>
  ({ type, event_date: day, payload_json, id, source, date_uncertainty_days, user_id: userId, quality_weight: 1 });
const symptom = (name, day = today, severity = 3) => record("symptom", day, { name, severity }, day + name);
const flow = (level, day = today) => record("flow", day, { level });
const diary = [
  record("period_start", "2026-09-15", {}), record("period_start", "2026-10-14", {}),
  record("period_start", "2026-11-13", {}),
  record("symptom", "2026-10-10", { name: "bloating", severity: 3 }, "first", "logged_same_day"),
  record("symptom", "2026-11-09", { name: "mood_changes", severity: 2 }, "second", "logged_same_day"),
];

const scenarios = [
  { name: "empty", events: [], omit: ["iron_pair", "preperiod_diary", "pcos_cycle_conversation"] },
  { name: "heavy", events: [flow("heavy")], include: ["iron_food"], omit: ["iron_pair", "hormonal_bleeding_diary"] },
  { name: "heavy and tired", events: [flow("heavy"), symptom("tiredness")], include: ["iron_pair", "sleep_energy_diary"] },
  { name: "cramps", events: [symptom("cramps")], include: ["cramps_impact_diary"], omit: ["iron_pair"] },
  { name: "unrelated pain", events: [symptom("pain")], omit: ["cramps_impact_diary", "gentle_period_movement"] },
  { name: "missed period", events: [symptom("missed_three_periods")], include: ["cycle_change_diary"], omit: ["pcos_cycle_conversation"] },
  { name: "declared PCOS", contexts: { condition: ["pcos"] }, adult: ["pcos_cycle_conversation"] },
  { name: "sleep and mood", events: [symptom("poor_sleep"), symptom("low_mood")], include: ["sleep_routine", "mood_help"] },
  { name: "night sweats", events: [symptom("night_sweats")], mid: ["midlife_symptom_diary"] },
  { name: "hormonal method", events: [flow("light")], contexts: { contraception: "hormonal" }, include: ["hormonal_bleeding_diary"], omit: ["copper_bleeding_diary"] },
  { name: "copper IUD", events: [flow("light")], contexts: { contraception: "copper_iud" }, include: ["copper_bleeding_diary"], omit: ["hormonal_bleeding_diary"] },
  { name: "prospective diary", events: diary, include: ["preperiod_diary"] },
];

for (const age of [13, 17, 18, 40, 52]) for (const diet of ["vegan", "vegetarian", "omnivore"]) {
  for (const { name, events = [], contexts, include = [], omit = [], adult = [], mid = [] } of scenarios) {
    test(`Wave 1 · ${age} · ${diet} · ${name}`, () => {
      const cards = matchReading(events, { ...settings, age, diet, contexts });
      const byId = new Map(cards.map(card => [card.id, card]));
      for (const id of include) assert.ok(byId.get(id)?.matched_because, id);
      for (const id of omit) assert.equal(byId.has(id), false, id);
      for (const id of adult) assert.equal(byId.has(id), age >= 18, id);
      for (const id of mid) assert.equal(byId.has(id), age >= 40, id);
      for (const card of cards) {
        assert.ok(evidenceFor(card.id)?.sources.length);
        assert.equal(card.enabled, false);
        assert.ok(card.dietary_tags.length === 0 || card.dietary_tags.includes(diet));
        assert.ok(age >= 18 || card.adolescent_safe);
        assert.ok(card.observation_days.every(day => day <= today));
        assert.ok(!Object.hasOwn(card, "alert"));
      }
    });
  }
}

test("Diary requires two usable cycles with same-day severity ratings", () => {
  const get = (events, contraception) => matchReading(events,
    { ...settings, age: 34, contexts: { contraception } }).find(card => card.id === "preperiod_diary");
  assert.deepEqual(get(diary).observation_days, ["2026-10-10", "2026-11-09"]);
  assert.equal(get(diary.slice(0, -1)), undefined);
  assert.equal(get(diary.map(event => event.id === "second" ? { ...event, source: "logged_late" } : event)), undefined);
  assert.equal(get(diary.map(event => event.id === "second" ? { ...event, payload_json: { name: "mood_changes" } } : event)), undefined);
  assert.equal(get(diary.map(event => event.event_date === "2026-11-13" ? { ...event, date_uncertainty_days: 2 } : event)), undefined);
  assert.equal(get(diary, "hormonal"), undefined);
});

test("Same logs produce distinct food and contraception reading only for declared context", () => {
  const events = [flow("heavy"), symptom("tiredness")];
  const get = (diet, contraception) => new Set(matchReading(events,
    { ...settings, age: 34, diet, contexts: { contraception } }).map(card => card.id));
  assert.equal(get("vegan").has("adult_fish"), false);
  assert.equal(get("omnivore").has("adult_fish"), true);
  assert.equal(get("vegan").has("copper_bleeding_diary"), false);
  assert.equal(get("vegan", "copper_iud").has("copper_bleeding_diary"), true);
});

test("Red-flag review candidates and planners cannot activate from ordinary observations", () => {
  const review = JSON.parse(readFileSync(new URL("../../../config/red_flag_review.json", import.meta.url)));
  assert.ok(review.candidates.length >= 4);
  for (const candidate of review.candidates) {
    assert.equal(candidate.enabled, false);
    assert.equal(candidate.status, "awaiting_review");
  }
  const severe = matchReading([flow("very_heavy"), symptom("pain", today, 5), symptom("dizziness", today, 5)],
    { ...settings, age: 52 });
  assert.ok(severe.length > 0);
  assert.ok(severe.every(card => !card.enabled && !review.candidates.some(item => item.id === card.id)));
  const input = { adult: true, supportive: true, diet: "vegan", allergies: { status: "known", avoid: [] },
    medication: "none", conditions: "none", readiness: "no_flags", level: "starting", equipment: "none" };
  assert.equal(previewMeals(input).status, "blocked");
  assert.equal(previewMovement(input).status, "blocked");
});
