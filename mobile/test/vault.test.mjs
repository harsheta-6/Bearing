import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { seal, unseal } from "../src/vault/envelope.ts";
import { readSnapshot, readWebExport, replaceRecords, undoRestore } from "../src/vault/snapshot.ts";

const passphrase = "fictional test passphrase";
const original = { id: "before", value: JSON.stringify({ label: "Fictional record" }) };
const replacement = { id: "after", value: JSON.stringify({ label: "Après 🌱" }) };

test("Backup round-trips Unicode and rejects a wrong passphrase or tampering", async () => {
  const data = JSON.stringify({ version: 1, records: [replacement] });
  const backup = await seal(data, passphrase, "backup", randomBytes);
  assert.ok(!backup.includes("Après"));
  assert.deepEqual(readSnapshot(await unseal(backup, passphrase, "backup")), [replacement]);
  await assert.rejects(unseal(backup, "different passphrase", "backup"));
  await assert.rejects(unseal(backup, passphrase, "key"), /Invalid encrypted file/);
  const damaged = JSON.parse(backup);
  damaged.data = (damaged.data[0] === "0" ? "1" : "0") + damaged.data.slice(1);
  await assert.rejects(unseal(JSON.stringify(damaged), passphrase, "backup"));
});

test("Database key wraps and unwraps under the key purpose", async () => {
  const key = randomBytes(32).toString("hex");
  const wrapped = await seal(key, passphrase, "key", randomBytes);
  assert.ok(!wrapped.includes(key));
  assert.equal(await unseal(wrapped, passphrase, "key"), key);
});

test("Restore is atomic on write failure and keeps one rollback snapshot on success", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE records (id TEXT PRIMARY KEY, value TEXT NOT NULL)");
    db.prepare("INSERT INTO records VALUES (?, ?)").run(original.id, original.value);
    const adapter = {
      execAsync: async sql => db.exec(sql),
      runAsync: async (sql, id, value) => db.prepare(sql).run(id, value),
    };
    const records = () => db.prepare("SELECT id, value FROM records").all().map(row => ({ ...row }));
    await assert.rejects(replaceRecords(adapter, [replacement, replacement]));
    assert.deepEqual(records(), [original]);
    await replaceRecords(adapter, [replacement]);
    assert.deepEqual(records(), [replacement]);
    await undoRestore(adapter);
    assert.deepEqual(records(), [original]);
  } finally {
    db.close();
  }
});

test("Malformed or duplicate records fail validation before storage", () => {
  assert.throws(() => readSnapshot(JSON.stringify({ version: 1, records: [original, original] })), /Invalid backup record/);
  assert.throws(() => readSnapshot(JSON.stringify({ version: 2, records: [] })), /Unsupported backup/);
  assert.throws(() => readSnapshot(JSON.stringify({ version: 1, records: [{ id: "id", value: "raw text" }] })), SyntaxError);
});

test("Web import is scoped to the exported profile", () => {
  const id = "00000000-0000-0000-0000-000000000001";
  const data = { format: "bearing-local-v1", profile: { id }, events: [{ user_id: id }], contexts: [] };
  assert.equal(readWebExport(JSON.stringify(data)).id, "web-profile:" + id);
  data.events[0].user_id = "another";
  assert.throws(() => readWebExport(JSON.stringify(data)), /supported Bearing web profile/);
});
