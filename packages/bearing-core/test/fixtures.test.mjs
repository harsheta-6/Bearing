import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catalog } from "../src/catalog.ts";
import { evidenceFor, nextContextQuestion } from "../src/week.ts";
import { test } from "node:test";
import { activeEvents, createCorrection, dateReadings, deriveCycles, deriveStarts, fixtureSchemaVersion, matchReading, parseNotes } from "../src/index.ts";

const data = JSON.parse(readFileSync(new URL("../fixtures/python-reference.json", import.meta.url)));

test("Every graph card and myth resolves to checked source and claim records", () => {
  const normalize = url => new URL(url).href;
  for (const node of catalog) {
    const card = node.reading;
    const claim = evidenceFor(card.id);
    assert.match(claim.content_sha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(claim.source_ids, node.source_ids);
    assert.equal(claim.status, card.source_status);
    assert.deepEqual(claim.sources.map(source => normalize(source.url)),
      [card.source_citation, card.additional_source].filter(Boolean).map(normalize));
    for (const myth of card.myths) {
      const claim = evidenceFor(myth.question, true);
      assert.match(claim.content_sha256, /^[a-f0-9]{64}$/);
      assert.equal(claim.source_checked, myth.checked_at);
      assert.deepEqual(claim.sources.map(source => normalize(source.url)), [myth.url, myth.additional].filter(Boolean).map(normalize));
    }
  }
  assert.equal(evidenceFor("missing-card"), undefined);
  assert.equal(evidenceFor("constructor"), undefined);
});

test("Context prompts are optional, relevant and prioritized one at a time", () => {
  const { events, age, gap_threshold } = data.reading[1];
  const userId = events[0].user_id;
  const irregular = { ...events.at(-1), payload_json: { name: "irregular_cycles" } };
  const options = { today: data.anchor, userId, age, gapThreshold: gap_threshold };
  const cards = matchReading([...events, irregular], options);
  assert.equal(nextContextQuestion(cards, {}, age), "diet");
  assert.equal(nextContextQuestion(cards, { diet: "not_provided" }, age), "pcos");
  assert.equal(nextContextQuestion(cards, { diet: "vegan", pcos: "not_provided" }, age), "contraception");
  assert.equal(nextContextQuestion(cards, { diet: "vegan", pcos: "not_provided", contraception: "not_provided" }, age), undefined);
  assert.equal(nextContextQuestion(cards, { diet: "vegan" }, 16), undefined);
  assert.equal(nextContextQuestion(matchReading([], options), {}, age), undefined);
  const pcosCards = matchReading(events, { ...options, contexts: { condition: ["pcos"] } });
  assert.ok(pcosCards.some(card => card.id === "pcos_plate"));
});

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
  test(`Reading parity · age ${entry.age} · ${entry.diet} · ${entry.contexts?.contraception ?? "default"}`, () => {
    const actual = matchReading(entry.events, {
      userId: entry.events[0].user_id, today: data.anchor, age: entry.age,
      diet: entry.diet, gapThreshold: entry.gap_threshold, resolved: entry.resolved, contexts: entry.contexts,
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
