import assert from "node:assert/strict";
import { test } from "node:test";
import { currentSteps, onboardingAnswers, skipStep, visibleFields } from "../src/onboarding.ts";
import { history, parseWorkspace, weekReading, workspaceFromOnboarding } from "../src/workspace.ts";

const today = "2026-12-14";
const adult = { dob: "1990-07" };
function finish(answers) {
  let count = 0;
  return workspaceFromOnboarding(answers, today, () => `fixture-${++count}`, `${today}T12:00:00Z`);
}

test("An adult can review all twelve steps or finish with only a birth month", () => {
  const steps = currentSteps(adult, today);
  assert.equal(steps.length, 12);
  assert.equal(steps[0].id, "welcome");
  assert.equal(steps.at(-1).id, "review");
  const workspace = finish(adult);
  assert.deepEqual(workspace.profile, { id: "fixture-1", dob: "1990-07" });
  assert.deepEqual(workspace.events, []);
  assert.deepEqual(workspace.metrics, []);
  assert.throws(() => finish({ name: "Fictional" }), /birth date/);
});

test("Skipping a section clears its answers without inventing negative answers", () => {
  const answers = { ...adult, diet: "vegetarian", allergies: "Fictional allergy", activity: "lightly_active" };
  const skipped = skipStep(answers, "food");
  assert.deepEqual(skipped, { ...adult, activity: "lightly_active" });
  assert.equal(finish(skipped).profile.readingContext, undefined);
});

test("A complete adult profile connects confirmed inputs and retains local context", () => {
  const workspace = parseWorkspace(JSON.stringify(finish({
    ...adult, periods: "started", lastStart: "2026-12-10", diet: "vegetarian", conditions: ["pcos", "migraine"],
    contraception: "copper_iud", height: "165", weight: "62", units: "metric", bmiReference: "asian_action_points",
    medications: ["thyroid"], region: "Fictional region", cycleDays: "31", reminders: "weekly_review",
  })), today);
  assert.deepEqual(workspace.profile.readingContext, { diet: "vegetarian", contraception: "copper_iud", pcos: "declared" });
  assert.ok(weekReading(workspace, today).cards.some(card => card.id === "pcos_plate"));
  assert.equal(history(workspace, today).starts[0].date, "2026-12-10");
  assert.equal(workspace.metrics[0].heightCm, 165);
  assert.equal(workspace.profile.bodySettings.reference, "asian_action_points");
  assert.deepEqual(workspace.profile.setupContext.medications, ["thyroid"]);
  assert.equal(workspace.profile.setupContext.reminders, "weekly_review");
});

test("Young, pre-menarche, and supportive profiles cannot submit hidden body fields", () => {
  const young = { dob: "2015-01", periods: "not_started", lastStart: today, height: "155", weight: "43", diet: "vegan" };
  const steps = currentSteps(young, today);
  assert.ok(!steps.some(step => ["body", "medicines", "hormones"].includes(step.id)));
  assert.deepEqual(visibleFields(steps.find(step => step.id === "periods"), young).map(field => field.key), ["periods"]);
  const workspace = finish(young);
  assert.deepEqual(workspace.events, []);
  assert.deepEqual(workspace.metrics, []);
  assert.equal(workspace.profile.readingContext, undefined);
  for (const context of [{ restriction: "yes" }, { eatingHistory: "declared" }, { pregnancy: "pregnant" }, { periods: "not_started" }]) {
    assert.equal(finish({ ...adult, ...context, height: "165", weight: "62", bmiReference: "who" }).metrics.length, 0);
  }
});

test("Invalid dates and numbers prevent completion instead of partially saving", () => {
  assert.throws(() => onboardingAnswers({ ...adult, cycleDays: "invalid" }, today), /cycle length/);
  assert.throws(() => finish({ ...adult, lastStart: "2026-12-15" }), /outside the allowed range/);
  assert.throws(() => finish({ ...adult, weight: "-1" }), /positive numbers/);
});
