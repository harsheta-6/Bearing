import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { activeEvents, createCorrection, dateReadings, deriveCycles, deriveStarts, fixtureSchemaVersion, matchReading, parseNotes } from "../src/index.ts";

const data = JSON.parse(readFileSync(new URL("../fixtures/python-reference.json", import.meta.url)));

for (const { input, order, expected } of data.dates) {
  test(`Date parity · ${input} · ${order}`, () => {
    assert.deepEqual(dateReadings(input, data.anchor, order), expected);
  });
}

for (const { input, expected, alternatives } of data.notes) {
  test(`Note parity · ${input}`, () => {
    const fields = new Map();
    const actualAlternatives = new Set();
    for (const proposal of parseNotes(input, data.anchor, "2000-01-01")) {
      for (const alternative of proposal.alternatives) actualAlternatives.add(alternative.event_date);
      const event = proposal.event;
      if (event.type === "note") continue;
      const payload = event.payload_json;
      for (const [key, value] of Object.entries({
        date: event.event_date, flow: payload.level, symptom: payload.name, severity: payload.severity,
        sleep: payload.answers?.sleep_hours, energy: payload.answers?.energy,
      })) {
        if (value === undefined) continue;
        if (!fields.has(key)) fields.set(key, new Set());
        fields.get(key).add(String(value));
      }
    }
    assert.deepEqual(Object.fromEntries([...fields].map(([key, set]) => [key, [...set].sort()])), expected);
    assert.deepEqual([...actualAlternatives].sort(), alternatives);
  });
}

for (const entry of data.cycles) {
  test(`Cycle parity · ${entry.resolved.length} resolved gaps`, () => {
    assert.deepEqual(deriveStarts(entry.events), entry.expected_starts);
    assert.deepEqual(deriveCycles(entry.events[0].user_id, entry.events, entry.resolved, entry.gap_threshold), entry.expected_cycles);
  });
}

for (const { input, expected } of data.proposals) {
  test(`Full note proposal parity · ${input}`, () => {
    assert.deepEqual(parseNotes(input, data.anchor, "2000-01-01"), expected);
  });
}

for (const entry of data.reading) {
  test(`Reading parity · age ${entry.age} · ${entry.diet}`, () => {
    const actual = matchReading(entry.events, {
      userId: entry.events[0].user_id, today: data.anchor, age: entry.age,
      diet: entry.diet, gapThreshold: entry.gap_threshold, resolved: entry.resolved,
    });
    assert.deepEqual(actual.map(card => Object.fromEntries(
      Object.keys(entry.expected[0]).map(key => [key, card[key]]),
    )), entry.expected);
  });
}

test("Only the latest active correction contributes to cycle starts", () => {
  const original = data.cycles[0].events[0];
  const metadata = { id: "replacement", recorded_at: data.anchor, dob: "2000-01-01", today: data.anchor };
  const replacement = createCorrection([original], original.user_id, original.id,
    { ...original, event_date: "2026-09-02" }, metadata);
  assert.deepEqual(deriveStarts(activeEvents([original, replacement])).map(start => start.date), ["2026-09-02"]);
  assert.deepEqual(activeEvents([original, replacement], [replacement.id]), []);
  assert.throws(() => createCorrection([original, replacement], original.user_id, original.id,
    original, { ...metadata, id: "stale" }), /no longer active/);
  assert.throws(() => createCorrection([original], original.user_id, original.id,
    { ...original, event_date: "2026-02-31" }, metadata), /outside the allowed range/);
});

test("Python fixtures use the mobile core schema", () => {
  assert.equal(data.version, fixtureSchemaVersion);
  assert.match(data.anchor, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(data.dates.length > 0);
  assert.ok(data.notes.length > 0);
  assert.ok(data.cycles.length > 0);
  assert.ok(data.reading.length > 0);
  for (const entry of data.dates) {
    assert.ok(entry.input);
    assert.ok(Array.isArray(entry.expected));
  }
});

test("Reference examples include ambiguous dates and explicit negation", () => {
  assert.ok(data.dates.some(entry => entry.expected.length > 1));
  const negated = data.notes.find(entry => entry.input.includes("not heavy"));
  assert.deepEqual(negated?.expected, {});
});

test("Cycle fixtures exercise gap resolution and reading fixtures exercise diet", () => {
  const [unresolved, resolved] = data.cycles;
  assert.notDeepEqual(unresolved.expected_cycles, resolved.expected_cycles);
  const omnivore = data.reading.find(entry => entry.age === 34 && entry.diet === "omnivore");
  const vegan = data.reading.find(entry => entry.age === 34 && entry.diet === "vegan");
  assert.notDeepEqual(omnivore.expected, vegan.expected);
  assert.ok(data.reading.every(entry => entry.expected.every(card => card.enabled === false)));
});
