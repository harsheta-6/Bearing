import assert from "node:assert/strict";
import { test } from "node:test";
import { appendObservations, bmiBand, bodyAccess, displayedBmi, newWorkspace, parseWorkspace,
  saveMeasurement, weekReading } from "../src/workspace.ts";

const today = "2026-12-14";
const adult = { id: "fictional-adult", dob: "2008-12-14" };
const first = { id: "measurement-1", date: today, heightCm: 165, weightKg: 62 };
const withMeasurements = (profile = adult, metrics = [first]) => ({ ...newWorkspace(profile, today), metrics });

test("BMI is visible from age 18 by default and separate from display options", () => {
  const workspace = withMeasurements();
  assert.equal(displayedBmi(workspace, today).toFixed(1), "22.8");
  const altered = { ...workspace, profile: { ...adult, units: "imperial", bodySettings: { reference: "asian_action_points" } } };
  assert.deepEqual(altered.metrics, workspace.metrics);
  assert.equal(displayedBmi(altered, today), displayedBmi(workspace, today));
  assert.deepEqual(weekReading(altered, today), weekReading(workspace, today));
  const legacy = parseWorkspace(JSON.stringify({ ...workspace, profile: { ...adult, showBmi: false } }), today);
  assert.equal(legacy.profile.bodySettings.hideBmi, true);
  assert.equal(displayedBmi(legacy, today), undefined);
  assert.equal(bodyAccess(legacy, today), "visible");
});

test("The WHO and Asian reference points differ without changing the BMI calculation", () => {
  assert.match(bmiBand(18.49, "who"), /Below/);
  assert.match(bmiBand(18.5, "who"), /lower and first/);
  assert.match(bmiBand(23, "who"), /lower and first/);
  assert.match(bmiBand(23, "asian_action_points"), /two upper/);
  assert.match(bmiBand(27.5, "asian_action_points"), /highest/);
  assert.match(bmiBand(30, "who"), /highest/);
});

test("Under-18, pregnancy, breastfeeding, postpartum and explicit hiding suppress BMI", () => {
  for (const context of [{ dob: "2008-12-15" }, { pregnancy: "pregnant" }, { pregnancy: "postpartum" },
    { pregnancy: "breastfeeding" }, { periods: "not_started" }, { bodySettings: { hidden: true } }]) {
    const workspace = withMeasurements({ ...adult, ...context });
    assert.notEqual(bodyAccess(workspace, today), "visible");
    assert.equal(displayedBmi(workspace, today), undefined);
    assert.throws(() => saveMeasurement(workspace, first, today), /unavailable/);
  }
});

test("Disclosed or logged restriction, and very low BMI with explicit missed-period logs hide measurements", () => {
  const log = (workspace, name) => appendObservations(workspace, [{ type: "symptom", event_date: today,
    date_uncertainty_days: 0, payload_json: { name } }], today, () => "event", `${today}T12:00:00Z`);
  const low = withMeasurements(adult, [{ ...first, weightKg: 42 }]);
  const missed = log(low, "no_period_three_months");
  assert.equal(bodyAccess(missed, today), "supportive");
  assert.equal(displayedBmi(missed, today), undefined);
  assert.equal(bodyAccess(log(withMeasurements(), "no_period_three_months"), today), "visible");
  assert.equal(bodyAccess(log(withMeasurements(), "restricted_eating"), today), "supportive");
  assert.equal(bodyAccess(withMeasurements({ ...adult, setupContext: { eatingHistory: "declared" } }), today), "supportive");
});

test("Repeating measurements is idempotent and an edited or newer measurement drives BMI", () => {
  const start = withMeasurements();
  assert.equal(saveMeasurement(start, { ...first, id: "repeat" }, today), start);
  const updated = saveMeasurement(start, { ...first, weightKg: 64 }, today);
  assert.equal(updated.metrics.length, 1);
  const next = saveMeasurement(updated, { id: "same-day", date: today, weightKg: 65 }, today);
  assert.equal(displayedBmi(next, today).toFixed(1), "23.9");
});
