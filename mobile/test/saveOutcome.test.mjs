import assert from "node:assert/strict";
import { test } from "node:test";
import { describeSave } from "../src/saveOutcome.ts";
import { history, newWorkspace, saveCorrection, saveObservations, undoObservationSave } from "../src/workspace.ts";

const today = "2026-03-12";
const now = today + "T12:00:00Z";
const initial = () => newWorkspace({ id: "fictional-profile", dob: "1990-01" }, today);
const observation = (type, payload_json) => ({ type, payload_json, event_date: today, date_uncertainty_days: 0 });
const flow = level => observation("flow", { level });
const rating = answers => observation("checkin", { answers });
const note = text => observation("note", { text });

function save(workspace, entries, source = "manual", choices) {
  let sequence = Math.max(0, ...workspace.events.map(event => Number(event.id.slice("event-".length))));
  return saveObservations(workspace, entries, today, () => `event-${++sequence}`, now, source, choices);
}

test("Repeat saves compare normalized content across sources and nested field order", () => {
  const first = save(initial(), [flow("moderate"), rating({ sleep: 3, energy: 4 }), note("A fictional entry")]);
  const repeat = save(first.workspace, [flow("medium"), rating({ energy: 4, sleep: 3 }), note(" A fictional entry ")], "imported");
  assert.equal(repeat.workspace, first.workspace);
  assert.deepEqual(repeat.writtenIds, []);
  assert.deepEqual(repeat.changes.map(item => item.kind), ["unchanged", "unchanged", "unchanged"]);
  assert.equal(describeSave(repeat.changes, true).text, "Import: 3 unchanged.");
});

test("A conflict saves nothing until resolved and Undo restores the previous flow", () => {
  const first = save(initial(), [flow("medium")]);
  assert.equal(describeSave(first.changes).text, "Saved: medium flow on 12 Mar.");
  const requested = [note("Fictional note"), flow("heavy")];
  const conflict = save(first.workspace, requested, "imported");
  assert.equal(conflict.workspace, first.workspace);
  assert.deepEqual(conflict.writtenIds, []);
  const kept = save(first.workspace, [flow("heavy")], "manual");
  const cancelled = save(first.workspace, [flow("heavy")], "manual", new Map([[kept.conflict.key, "keep"]]));
  assert.equal(cancelled.workspace, first.workspace);
  assert.equal(cancelled.changes[0].kind, "skipped");
  const replaced = save(first.workspace, requested, "imported", new Map([[conflict.conflict.key, "replace"]]));
  assert.equal(describeSave(replaced.changes, true).text, "Import: 1 saved, 1 updated.");
  assert.ok(describeSave(replaced.changes, true).details.includes("Updated 12 Mar: medium flow to heavy flow."));
  assert.equal(history(replaced.workspace, today).events.filter(entry => entry.type === "flow").length, 1);
  assert.deepEqual(undoObservationSave(replaced.workspace, replaced.writtenIds), first.workspace);
  assert.deepEqual(save(replaced.workspace, requested, "imported").writtenIds, []);
});

test("Nonconflicting check-in ratings merge and re-saving a subset is unchanged", () => {
  const first = save(initial(), [rating({ energy: 4 })]);
  const merged = save(first.workspace, [rating({ sleep: 3 })]);
  assert.equal(describeSave(merged.changes).text, "Combined with your earlier entry for 12 Mar.");
  assert.deepEqual(history(merged.workspace, today).events[0].payload_json.answers, { energy: 4, sleep: 3 });
  assert.equal(save(merged.workspace, [rating({ sleep: 3 })]).workspace, merged.workspace);
  assert.deepEqual(undoObservationSave(merged.workspace, merged.writtenIds), first.workspace);
  const update = [rating({ sleep: 5 })];
  const conflict = save(merged.workspace, update);
  const revised = save(merged.workspace, update, "manual", new Map([[conflict.conflict.key, "replace"]]));
  assert.deepEqual(history(revised.workspace, today).events[0].payload_json.answers, { energy: 4, sleep: 5 });
});

test("An edited entry reports unchanged when no fields differ and preserves the original on Undo", () => {
  const first = save(initial(), [flow("medium")]);
  const existing = first.writtenIds[0];
  const repeat = saveCorrection(first.workspace, existing, flow("moderate"), today, "edit", now);
  assert.equal(describeSave(repeat.changes).text, "12 Mar already has this: medium flow.");
  assert.equal(repeat.workspace, first.workspace);
  const edit = saveCorrection(first.workspace, existing, flow("heavy"), today, "edit", now);
  assert.equal(edit.changes[0].kind, "updated");
  assert.deepEqual(undoObservationSave(edit.workspace, edit.writtenIds), first.workspace);
});

test("An import keeps only the final selected version and cannot partially commit invalid rows", () => {
  const input = [flow("light"), flow("heavy")];
  const workspace = initial();
  const conflict = save(workspace, input, "imported");
  const ready = save(workspace, input, "imported", new Map([[conflict.conflict.key, "replace"]]));
  assert.equal(ready.workspace.events.length, 1);
  assert.equal(ready.workspace.events[0].payload_json.level, "heavy");
  assert.equal(describeSave(ready.changes, true).text, "Import: 1 saved.");
  const repeatConflict = save(ready.workspace, input, "imported");
  const decisions = new Map([[repeatConflict.conflict.key, "replace"]]);
  const secondChoice = save(ready.workspace, input, "imported", decisions);
  decisions.set(secondChoice.conflict.key, "replace");
  assert.equal(save(ready.workspace, input, "imported", decisions).workspace, ready.workspace);
  assert.throws(() => saveObservations(ready.workspace, [note("New note")], today,
    () => ready.writtenIds[0], now), /ID was reused/);
  assert.throws(() => save(workspace, [note("First row"), flow("invalid")], "imported"), /Invalid flow/);
  assert.deepEqual(workspace.events, []);
});
