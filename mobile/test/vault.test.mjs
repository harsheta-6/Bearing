import assert from "node:assert/strict";
import { randomBytes, scrypt } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { promisify } from "node:util";
import { seal, unseal } from "../src/vault/envelope.ts";
import { readSnapshot, readWebExport, replaceRecords, undoRestore } from "../src/vault/snapshot.ts";

const passphrase = "fictional test passphrase";
const original = { id: "before", value: JSON.stringify({ label: "Fictional record" }) };
const replacement = { id: "after", value: JSON.stringify({ label: "Après 🌱" }) };
const derive = promisify(scrypt);
const kdf = (password, salt) => derive(password, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 });

test("Backup round-trips Unicode and rejects a wrong passphrase or tampering", async () => {
  const data = JSON.stringify({ version: 1, records: [replacement] });
  const backup = await seal(data, passphrase, "backup", randomBytes, kdf);
  assert.ok(!backup.includes("Après"));
  assert.deepEqual(readSnapshot(await unseal(backup, passphrase, "backup", kdf)), [replacement]);
  await assert.rejects(unseal(backup, "different passphrase", "backup", kdf));
  await assert.rejects(unseal(backup, passphrase, "key", kdf), /Invalid encrypted file/);
  const damaged = JSON.parse(backup);
  damaged.data = (damaged.data[0] === "0" ? "1" : "0") + damaged.data.slice(1);
  await assert.rejects(unseal(JSON.stringify(damaged), passphrase, "backup", kdf));
});

test("Database key wraps and unwraps under the key purpose", async () => {
  const key = randomBytes(32).toString("hex");
  const wrapped = await seal(key, passphrase, "key", randomBytes, kdf);
  assert.ok(!wrapped.includes(key));
  assert.equal(await unseal(wrapped, passphrase, "key", kdf), key);
});

test("Rewrapping a vault key preserves the key and requires the new passphrase", async () => {
  const key = randomBytes(32).toString("hex");
  const before = await seal(key, passphrase, "key", randomBytes, kdf);
  const next = "new fictional vault passphrase";
  const after = await seal(await unseal(before, passphrase, "key", kdf), next, "key", randomBytes, kdf);
  assert.equal(await unseal(after, next, "key", kdf), key);
  await assert.rejects(unseal(after, passphrase, "key", kdf));
});

test("An envelope produced before native derivation opens with the same Unicode passphrase", async () => {
  const legacy = JSON.stringify({
    version: 1, purpose: "key", salt: "000102030405060708090a0b0c0d0e0f", nonce: "000102030405060708090a0b",
    data: "66fce664bff618a0d0a5d226d29b8cc9ad3e944f758fc4b3061d07d43c6095006cf410f4051958d526469e542edcef5b3bed0f3effbdc7906eeba27faeacfc5e778d15febbc3599d3129bd56992357b5",
  });
  assert.equal(await unseal(legacy, "fictional café 🌱 passphrase", "key", kdf), "ab".repeat(32));
});

test("A half-typed log can be restored from an encrypted vault snapshot", async () => {
  const draft = { id: "mobile-drafts-v1", value: JSON.stringify({
    "today.method": "Write a note", "today.text": "Fictional unfinished note…",
  }) };
  const sealed = await seal(JSON.stringify({ version: 1, records: [draft] }), passphrase, "backup", randomBytes, kdf);
  assert.ok(!sealed.includes("unfinished"));
  assert.deepEqual(readSnapshot(await unseal(sealed, passphrase, "backup", kdf)), [draft]);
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
