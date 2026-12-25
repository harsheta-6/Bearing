export type VaultRecord = { id: string; value: string };

export function readWebExport(raw: string): VaultRecord {
  if (raw.length > 1_048_576) throw new Error("The profile export is too large.");
  const data = JSON.parse(raw);
  const id = data?.profile?.id;
  if (data?.format !== "bearing-local-v1" || typeof id !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
    !Array.isArray(data.events) || !Array.isArray(data.contexts) ||
    !data.events.every((event: { user_id?: string } | null) => event?.user_id === id)) {
    throw new Error("This file is not a supported Bearing web profile export.");
  }
  return { id: "web-profile:" + id.toLowerCase(), value: JSON.stringify(data) };
}

export function readSnapshot(raw: string): VaultRecord[] {
  const data = JSON.parse(raw);
  if (!data || data.version !== 1 || !Array.isArray(data.records) || data.records.length > 10_000) {
    throw new Error("Unsupported backup contents.");
  }
  const ids = new Set<string>();
  return data.records.map((record: VaultRecord) => {
    if (!record || typeof record.id !== "string" || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(record.id) ||
      ids.has(record.id) || typeof record.value !== "string" || record.value.length > 1_048_576) {
      throw new Error("Invalid backup record.");
    }
    JSON.parse(record.value);
    ids.add(record.id);
    return { id: record.id, value: record.value };
  });
}

export async function replaceRecords(
  db: { execAsync(sql: string): Promise<unknown>; runAsync(sql: string, id: string, value: string): Promise<unknown> },
  records: readonly VaultRecord[],
) {
  await db.execAsync("BEGIN IMMEDIATE");
  try {
    await db.execAsync("CREATE TABLE IF NOT EXISTS restore_previous (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)");
    await db.execAsync("DELETE FROM restore_previous; INSERT INTO restore_previous SELECT id, value FROM records");
    await db.execAsync("DELETE FROM records");
    for (const record of records) await db.runAsync("INSERT INTO records (id, value) VALUES (?, ?)", record.id, record.value);
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}

export async function undoRestore(
  db: { execAsync(sql: string): Promise<unknown> },
) {
  await db.execAsync("BEGIN IMMEDIATE");
  try {
    await db.execAsync("DELETE FROM records; INSERT INTO records SELECT id, value FROM restore_previous; DROP TABLE restore_previous");
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}
