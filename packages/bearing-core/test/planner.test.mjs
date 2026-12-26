import assert from "node:assert/strict";
import { test } from "node:test";
import { plannerSources, previewMeals, previewMovement, profilePlanGate, recipeMatches, shoppingList, swapMeal } from "../src/index.ts";

const sample = {
  diet: "vegan", allergies: { status: "known", avoid: [] }, medication: "none", conditions: "none",
  adult: true, supportive: false, readiness: "no_flags", equipment: "none", level: "starting",
};

test("Preview returns seven distinct meals and respects diet and allergy exclusions", () => {
  const vegan = previewMeals(sample);
  const omnivore = previewMeals({ ...sample, diet: "omnivore" });
  assert.equal(vegan.status, "preview");
  assert.equal(vegan.review, "awaiting_review");
  assert.equal(vegan.value.source, plannerSources.food);
  assert.equal(new Set(vegan.value.days.map(recipe => recipe.id)).size, 7);
  assert.ok(vegan.value.days.every(recipe => recipe.diet === "vegan"));
  assert.notDeepEqual(vegan.value.days, omnivore.value.days);
  const excluded = previewMeals({ ...sample, diet: "omnivore", allergies: { status: "known", avoid: ["fish", "soy", "egg"] } });
  assert.ok(excluded.value.eligible.every(recipe => recipe.ingredients.every(item =>
    item.allergens.every(tag => !["fish", "soy", "egg"].includes(tag)))));
  assert.equal(recipeMatches({ ...vegan.value.days[0], ingredients: [{ name: "Unknown", cups: 1, allergens: null }] }, sample), false);
});

test("Swaps enforce eligibility, preserve other days, and recompute shopping quantities", () => {
  const { days, eligible } = previewMeals(sample).value;
  const replacement = eligible.find(item => item.id === "tofu-rice");
  const changed = swapMeal(0, replacement.id, days, sample);
  assert.deepEqual(changed.slice(1), days.slice(1));
  assert.equal(shoppingList(changed).find(item => item.name === "Prepared tofu").cups, 0.5);
  assert.equal(shoppingList(changed).find(item => item.name === "Cooked rice").cups,
    shoppingList(days).find(item => item.name === "Cooked rice").cups);
  assert.throws(() => swapMeal(0, days[1].id, days, sample), /eligible recipe/);
  assert.throws(() => swapMeal(0, replacement.id, days, { ...sample, allergies: { status: "known", avoid: ["soy"] } }), /eligible recipe/);
});

test("Medication, condition, age, and supportive gates apply to both planners", () => {
  for (const [patch, reason] of [
    [{ medication: "declared" }, "medication"], [{ medication: "unknown" }, "medication"],
    [{ conditions: "declared" }, "conditions"], [{ conditions: "unknown" }, "conditions"],
    [{ adult: false }, "age"], [{ supportive: true }, "supportive"],
  ]) {
    assert.deepEqual(previewMeals({ ...sample, ...patch }), { status: "blocked", reason });
    assert.deepEqual(previewMovement({ ...sample, ...patch }), { status: "blocked", reason });
  }
  for (const allergies of [{ status: "unknown" }, { status: "known", avoid: [], other: true }]) {
    assert.deepEqual(previewMeals({ ...sample, allergies }), { status: "blocked", reason: "allergies" });
  }
  assert.equal(profilePlanGate.enabled, false);
});

test("Movement varies by environment and level and pauses for readiness flags", () => {
  const chair = previewMovement({ ...sample, equipment: "chair" });
  const outdoors = previewMovement({ ...sample, equipment: "outdoors", level: "active" });
  assert.equal(chair.review, "awaiting_review");
  assert.equal(chair.value.source, plannerSources.movement);
  assert.notEqual(chair.value.session.title, outdoors.value.session.title);
  assert.notDeepEqual(chair.value.days, outdoors.value.days);
  for (const readiness of ["flag", "unknown"]) {
    assert.deepEqual(previewMovement({ ...sample, readiness }), { status: "blocked", reason: "readiness" });
  }
});
