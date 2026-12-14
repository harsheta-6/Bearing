import { test } from "node:test";
import assert from "node:assert/strict";
import { exampleIntervals, localIntervals, summarize } from "../src/cycleStrip.ts";

const confirmed = (...lengths) => lengths.map((days, index) => ({
  start: new Date(Date.UTC(2025, index, 1)).toISOString().slice(0, 10), days, status: "confirmed",
}));

test("four dates give three completed lengths and an open bar", () => {
  const starts = ["2026-01-01", "2026-01-29", "2026-02-27", "2026-04-09"].map(date => ({ date }));
  const cycles = [28, 29, 41].map((length_days, i) => ({
    start_date: starts[i].date, next_start_date: starts[i + 1].date, eligible: true, length_days,
  }));
  const strip = summarize(localIntervals({ starts }, cycles), 28);
  assert.deepEqual(strip.bars.map(bar => bar.days), [28, 29, 41, null]);
  assert.equal(strip.bars.at(-1).status, "open");
  assert.match(strip.takeaway, /41 days.*longer than your usual 28 to 29 days/);
});

test("sparse records give progress without a personal comparison", () => {
  assert.match(summarize(confirmed(28), 18).takeaway, /Log 2 more periods/);
  const result = summarize(confirmed(28, 41), 18);
  assert.match(result.takeaway, /Log 1 more period /);
  assert.equal(result.usual, null);
  assert.equal(result.bars[1].comparison, null);
});

test("age bands include their endpoints", () => {
  const markers = (age, ...days) => summarize(confirmed(...days), age).bars.map(bar => bar.outside);
  assert.deepEqual(markers(17, 20, 21, 45, 46), ["shorter", null, null, "longer"]);
  assert.deepEqual(markers(18, 23, 24, 38, 39), ["shorter", null, null, "longer"]);
});

test("all bars and the takeaway use the same six prior confirmed cycles", () => {
  const strip = summarize(confirmed(44, 28, 29, 30, 28, 31, 30, 26), 32);
  assert.deepEqual(strip.usual, [28, 31]);
  assert.equal(strip.bars[3].comparison, null);
  assert.equal(strip.bars.at(-1).comparison, "shorter");
  assert.match(strip.takeaway, /shorter than your usual 28 to 31 days/);
  assert.match(summarize(confirmed(28, 29, 28), 20).takeaway, /within your usual/);
});

test("two groups of six are needed for the spread comparison", () => {
  const data = confirmed(28, 28, 28, 28, 28, 28, 24, 41, 27, 34, 32, 29);
  assert.equal(summarize(data.slice(1), 42).widening, false);
  assert.match(summarize(data, 42).takeaway, /varied more lately.*24 to 41 days/);
});

test("approximate and unknown intervals cannot set the range or reopen answered gaps", () => {
  const gap = { days: 59, start: "2025-04-01", status: "pending" };
  const history = confirmed(28, 30, 29);
  assert.match(summarize([...history, gap], 28).takeaway, /April 2025/);
  const answered = summarize([...history, { ...gap, status: "unknown" }], 28);
  assert.equal(answered.needsReview, false);
  assert.match(answered.takeaway, /unknown/);
  const result = summarize([...history, { ...gap, status: "approximate" }, ...confirmed(32)], 28);
  assert.deepEqual(result.usual, [28, 30]);
  assert.equal(result.bars[3].outside, null);
});

test("a remembered boundary makes both adjacent bars approximate", () => {
  const starts = [{ date: "2026-01-01" }, { date: "2026-02-01", date_uncertainty_days: 5 }, { date: "2026-03-01" }];
  const rows = [31, 28].map((length_days, i) => ({
    start_date: starts[i].date, next_start_date: starts[i + 1].date, eligible: true, length_days,
  }));
  assert.deepEqual(localIntervals({ starts }, rows).map(r => r.status), ["approximate", "approximate", "open"]);
});

test("examples use only supplied snapshot intervals", () => {
  const snapshot = { features_json: { cycle_intervals: [
    { start: { date: "2025-05-02" }, length_days: 59, eligible: false },
  ] } };
  const example = summarize(exampleIntervals(snapshot), 40, true);
  assert.equal(example.bars.length, 1);
  assert.match(example.takeaway, /example/);
  assert.doesNotMatch(example.takeaway, /your/i);
});


test("local log entry, history and weekly suggestions resolve independently", async () => {
  const { readRoute } = await import("../src/route.ts");
  const originalWindow = globalThis.window;
  try {
    for (const [hash, page] of [
      ["#/local/add/text", "add"],
      ["#/local/checkin/weekly", "checkin"],
      ["#/local/timeline", "timeline"],
      ["#/local/suggestions", "suggestions"],
    ]) {
      globalThis.window = { location: { hash } };
      assert.equal(readRoute().page, page);
    }
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
