import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { history, historyDays, newWorkspace, saveDayEdits, saveObservations, undoObservationSave } from "../src/workspace.ts";

const date = "2026-03-12";
const now = `${date}T12:00:00Z`;
const make = (type, payload_json, event_date = date) => ({ type, payload_json, event_date, date_uncertainty_days: 0 });

function fixture() {
  let sequence = 0;
  const id = () => `event-${++sequence}`;
  const initial = newWorkspace({ id: "test-profile", dob: "1990-01" }, date);
  const { workspace } = saveObservations(initial, [
    make("period_start", {}), make("flow", { level: "light" }), make("symptom", { name: "cramps", severity: 2 }),
    make("note", { text: "Fictional note" }, "2026-03-11"),
  ], date, id, now);
  return { workspace, id };
}

test("Three observations on one date share a day card and days sort newest first", () => {
  const { workspace } = fixture();
  const days = historyDays(workspace, history(workspace, date).events);
  assert.deepEqual(days.map(day => [day.date, day.entries.length]), [[date, 3], ["2026-03-11", 1]]);
  const screen = readFileSync(new URL("../src/History.tsx", import.meta.url), "utf8");
  const controls = readFileSync(new URL("../src/Controls.tsx", import.meta.url), "utf8");
  assert.equal((screen.match(/icon="edit"/g) ?? []).length, 1);
  assert.match(screen, /label=\{`Edit \$\{date\}`\}/);
  assert.match(controls, /iconTarget: \{ width: 48, height: 48/);
  assert.match(controls, /iconFrame: \{ width: 24, height: 24/);
});

test("Saving a day applies multiple corrections and a removal together, with undo", () => {
  const { workspace, id } = fixture();
  const [start, flow, symptom] = workspace.events;
  const edits = new Map([[start.id, null], [flow.id, make("flow", { level: "medium" })],
    [symptom.id, make("symptom", { name: "cramps", severity: 4 })]]);
  const result = saveDayEdits(workspace, date, edits, date, id, now);
  const [day] = historyDays(result.workspace, history(result.workspace, date).events);
  assert.equal(day.entries.length, 2);
  assert.deepEqual(day.entries.map(entry => entry.payload_json), [{ name: "cramps", severity: 4 }, { level: "medium" }]);
  assert.ok(day.changes.some(entry => entry.id === start.id));
  assert.ok(day.changes.some(entry => entry.supersedes_id === flow.id));
  const restored = undoObservationSave(result.workspace, result.writtenIds, result.deletedIds);
  assert.deepEqual(history(restored, date), history(workspace, date));
  assert.deepEqual(restored.events, workspace.events);
});

test("An invalid change leaves every observation in the original day intact", () => {
  const { workspace, id } = fixture();
  const edits = new Map([[workspace.events[1].id, make("flow", { level: "heavy" })],
    [workspace.events[2].id, make("symptom", { name: "cramps", severity: 8 })]]);
  assert.throws(() => saveDayEdits(workspace, date, edits, date, id, now), /Invalid symptom/);
  assert.equal(workspace.events.length, 4);
  assert.equal(workspace.events[1].payload_json.level, "light");
});
