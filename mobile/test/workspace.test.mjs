import assert from "node:assert/strict";
import { test } from "node:test";
import { parseNotes } from "bearing-core";
import { previewCsv } from "../src/imports.ts";
import { ageMonthsFor, birthDateBounds, requireEligibleBirthDate } from "../src/birthDate.ts";
import { appendObservations, correctObservation, displayedBmi, history, readingAllowed,
  measurement, metricsAllowed, newWorkspace, parseWorkspace, pubertyReadingOnly, recordGapAnswer, weekReading, workspaceFromWeb } from "../src/workspace.ts";

const today = "2026-12-14";
const now = today + "T12:00:00Z";
const user = { id: "00000000-0000-0000-0000-000000000001", dob: "1990-01-01" };
const ids = () => {
  let number = 0;
  return () => "event-" + ++number;
};
const start = date => ({ event_date: date, type: "period_start", date_uncertainty_days: 0, payload_json: {} });

test("Birth month and year can be saved without a day or optional answers", () => {
  const setup = newWorkspace({ ...user, dob: "1990-01" }, today);
  assert.deepEqual(parseWorkspace(JSON.stringify(setup)), setup);
  assert.equal(ageMonthsFor("2008-12-15", today), 215);
  assert.equal(ageMonthsFor("2008-12-14", today), 216);
  assert.equal(ageMonthsFor("2008-12", today), 215);
  assert.deepEqual(birthDateBounds("2008-02"), { earliest: "2008-02-01", latest: "2008-02-29" });
  assert.throws(() => ageMonthsFor("2007-02-29", today));
  assert.throws(() => ageMonthsFor("2027-01", today));
  assert.throws(() => requireEligibleBirthDate("2016-12-15", today), /age 10/);
  assert.equal(requireEligibleBirthDate("2016-12-14", today), 120);
});

test("Legacy age-only records keep their history while age-dependent features await a birth date", () => {
  const saved = appendObservations(newWorkspace(user, today), [start(today)], today, ids(), now);
  const legacy = parseWorkspace(JSON.stringify({ ...saved, profile: { id: user.id, ageBand: "18–39" } }), today);
  assert.deepEqual(legacy.profile, { id: user.id });
  assert.equal(history(legacy, today).events.length, 1);
  assert.equal(metricsAllowed(legacy.profile, today), false);
  assert.deepEqual(weekReading(legacy, today).cards, []);
  const existing = parseWorkspace(JSON.stringify({ ...saved, profile: { ...user, ageBand: "18–39" } }), today);
  assert.deepEqual(existing, saved);
});

test("Young and pre-menarche profiles retain raw logs with puberty-only reading", () => {
  for (const profile of [{ ...user, dob: "2015-01" }, { ...user, periods: "not_started" }]) {
    const saved = appendObservations(newWorkspace(profile, today), [start(today)], today, ids(), now);
    assert.equal(pubertyReadingOnly(profile, today), true);
    assert.equal(history(saved, today).events.length, 1);
    assert.deepEqual(history(saved, today).starts, []);
    assert.equal(metricsAllowed(profile, today), false);
    assert.deepEqual(weekReading(saved, today).cards, []);
  }
  assert.throws(() => newWorkspace({ ...user, dob: "2017-01" }, today), /age 10/);
  assert.throws(() => parseWorkspace(JSON.stringify({ ...newWorkspace(user, today), profile: { ...user, dob: "2017-01" } }), today), /age 10/);
});

test("Adolescent-only reading includes the final month before the eighteenth birthday", () => {
  const profile = { ...user, dob: "2008-12-15" };
  const saved = appendObservations(newWorkspace(profile, today), [{
    type: "symptom", event_date: today, date_uncertainty_days: 0, payload_json: { name: "cramps" },
  }], today, ids(), now);
  assert.ok(weekReading(saved, today).cards.some(card => card.id === "teen_cramps"));
  assert.ok(!weekReading(saved, "2026-12-15").cards.some(card => card.id === "teen_cramps"));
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

test("CSV preview rejects a non-leap date after a valid row and accepts the corrected batch", () => {
  const review = csv => previewCsv(csv, "1997-05-01", "2025-03-01").map(({ event }) =>
    [event.event_date, event.payload_json.level]);
  const valid = "date,flow\n2025-02-27,moderate\n";
  assert.deepEqual(review(valid), [["2025-02-27", "medium"]]);
  assert.throws(() => review(valid + "2025-02-29,light"), /CSV row 3\. Observation date/);
  assert.deepEqual(review(valid + "2025-02-28,light"), [["2025-02-27", "medium"], ["2025-02-28", "light"]]);
});

test("Body measurements use canonical units and BMI stays hidden behind its gates", () => {
  const profile = { ...user, units: "imperial" };
  const item = measurement({ id: "m", date: today, height: "5", inches: "8", weight: "150", waist: "" }, profile, today);
  assert.ok(Math.abs(item.heightCm - 172.72) < 0.001);
  const workspace = { ...newWorkspace(profile), metrics: [item] };
  assert.equal(displayedBmi(workspace, today).toFixed(1), "22.8");
  const enabled = workspace;
  for (const context of [{ dob: "2008-12-15" }, { restriction: true }, { pregnancy: "breastfeeding" }]) {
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
