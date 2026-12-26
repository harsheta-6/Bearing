import assert from "node:assert/strict";
import { test } from "node:test";
import { parseNotes } from "bearing-core";
import { previewCsv } from "../src/imports.ts";
import { ageBandFor, appendObservations, correctObservation, displayedBmi, history, readingAllowed,
  measurement, newWorkspace, parseWorkspace, recordGapAnswer, weekReading, workspaceFromWeb } from "../src/workspace.ts";

const today = "2026-12-14";
const now = today + "T12:00:00Z";
const user = { id: "00000000-0000-0000-0000-000000000001", ageBand: "18–39" };
const ids = () => {
  let number = 0;
  return () => "event-" + ++number;
};
const start = date => ({ event_date: date, type: "period_start", date_uncertainty_days: 0, payload_json: {} });

test("Age-only onboarding keeps optional answers absent", () => {
  const setup = newWorkspace(user);
  assert.deepEqual(parseWorkspace(JSON.stringify(setup)), setup);
  assert.equal(ageBandFor("2008-12-15", today), "13–17");
  assert.equal(ageBandFor("2008-12-14", today), "18–39");
  assert.throws(() => ageBandFor("2018-01-01", today));
});

test("A skipped reading question survives vault serialization without recording a negative answer", () => {
  const workspace = newWorkspace({ ...user, readingContext: { pcos: "not_provided", diet: "vegetarian" } });
  assert.deepEqual(parseWorkspace(JSON.stringify(workspace)).profile.readingContext,
    { pcos: "not_provided", diet: "vegetarian" });
  for (const pregnancy of ["pregnant", "postpartum", "breastfeeding"]) {
    assert.equal(readingAllowed({ pregnancy }), false);
  }
});

test("This week uses restored preferences and active observations after a correction", () => {
  const profile = { ...user, readingContext: { diet: "omnivore", pcos: "declared" } };
  const records = [{ type: "flow", payload_json: { level: "heavy" } },
    { type: "symptom", payload_json: { name: "tiredness" } }].map(event => ({
    ...event, event_date: today, date_uncertainty_days: 0,
  }));
  const stored = parseWorkspace(JSON.stringify(appendObservations(newWorkspace(profile), records, today, ids(), now)));
  const { cards } = weekReading(stored, today);
  assert.ok(cards.some(card => card.id === "iron_pair" && card.observation_days.includes(today)));
  assert.ok(cards.some(card => card.id === "pcos_plate"));
  const corrected = correctObservation(stored, stored.events[0].id,
    { ...records[0], payload_json: { level: "light" } }, today, "corrected", now);
  assert.ok(!weekReading(corrected, today).cards.some(card => card.id === "iron_pair"));
  assert.deepEqual(weekReading({ ...stored, profile: { ...profile, pregnancy: "postpartum" } }, today).cards, []);
});

test("Imported notes are reviewed, then saved with cycle correction history", () => {
  const input = "10th December 2026: I felt tired";
  const selected = parseNotes(input, today, "1900-01-01").map(proposal => proposal.event);
  const setup = newWorkspace(user);
  assert.equal(setup.events.length, 0);
  const saved = appendObservations(setup, [start("2026-09-01"), start("2026-11-01"), ...selected], today, ids(), now, "extracted_text");
  assert.equal(history(saved).events.at(-1).payload_json.name, "tiredness");
  const pair = ["2026-09-01", "2026-11-01"];
  assert.equal(history(saved).cycles[0].eligible, false);
  assert.equal(history(recordGapAnswer(saved, pair, "unknown")).cycles[0].answered_unknown, true);
  assert.equal(history(recordGapAnswer(saved, pair, "resolved")).cycles[0].eligible, true);
  const corrected = correctObservation(saved, saved.events[0].id, start("2026-09-02"), today, "corrected", now);
  assert.equal(corrected.events.length, saved.events.length + 1);
  assert.equal(history(corrected).starts[0].date, "2026-09-02");
  assert.equal(history(corrected).events[0].supersedes_id, saved.events[0].id);
});

test("CSV preview handles quoted fields, normalizes values and rejects invalid rows", () => {
  const proposals = previewCsv('date,flow,note\r\n2026-12-10,moderate,"test, quoted"', "1900-01-01", today);
  assert.deepEqual(proposals.map(item => item.event.payload_json), [{ level: "medium" }, { text: "test, quoted" }]);
  assert.throws(() => previewCsv("date\n2026-02-31", "1900-01-01", today), /CSV row 2/);
});

test("Body measurements use canonical units and BMI stays hidden behind its gates", () => {
  const profile = { ...user, units: "imperial" };
  const item = measurement({ id: "m", date: today, height: "5", inches: "8", weight: "150", waist: "" }, profile, today);
  assert.ok(Math.abs(item.heightCm - 172.72) < 0.001);
  const workspace = { ...newWorkspace(profile), metrics: [item] };
  assert.equal(displayedBmi(workspace, today), undefined);
  const enabled = { ...workspace, profile: { ...profile, showBmi: true } };
  assert.equal(displayedBmi(enabled, today), 22.8);
  for (const context of [{ ageBand: "13–17" }, { restriction: true }, { pregnancy: "breastfeeding" }]) {
    assert.equal(displayedBmi({ ...enabled, profile: { ...enabled.profile, ...context } }, today), undefined);
  }
  const restricted = appendObservations(enabled, [{
    type: "symptom", event_date: today, date_uncertainty_days: 0, payload_json: { name: "restricted_eating" },
  }], today, ids(), now);
  assert.equal(displayedBmi(restricted, today), undefined);
});

test("Web activation retains original IDs and undone observations stay inactive", () => {
  const web = {
    format: "bearing-local-v1", profile: { id: user.id, dob: "1990-01-01", nickname: "Fictional" },
    events: [{ ...start(today), id: "old", user_id: user.id, source: "logged_same_day", quality_weight: 1 }],
    undone_events: [{ event_id: "old" }],
  };
  const workspace = workspaceFromWeb(JSON.stringify(web), today);
  assert.equal(workspace.events[0].id, "old");
  assert.equal(history(workspace).events.length, 0);
});
