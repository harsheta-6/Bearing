import { bytesToHex } from "@noble/ciphers/utils";
import { getRandomBytesAsync } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync } from "expo-sqlite";
import { Directory, File, Paths } from "expo-file-system";
import type { SQLiteDatabase } from "expo-sqlite";
import { seal, timeVaultStep, unseal } from "./envelope";
import type { VaultTiming } from "./envelope";
import { deriveNativeKey, requireNativeKdf } from "./nativeKdf";
import { readSnapshot, readWebExport, replaceRecords, undoRestore } from "./snapshot";
import type { VaultRecord } from "./snapshot";
import { parseWorkspace, workspaceId } from "../workspace";
import { readLockDelay } from "./backgroundLock";
import type { LockDelay } from "./backgroundLock";

const wrappedKey = "bearing.vault.v1";
const biometricKey = "bearing.biometric.v1";
const retryKey = "bearing.retry.v1";
const eraseKey = "bearing.erase.v1";
const lockDelayKey = "bearing.lock-delay.v1";
const secure = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const auth = { ...secure, requireAuthentication: true, authenticationPrompt: "Unlock your Bearing vault" };
const dbName = "bearing-vault.db";

function vaultDatabaseFile(suffix = "") {
  const directory = defaultDatabaseDirectory.startsWith("file://")
    ? defaultDatabaseDirectory
    : `file://${defaultDatabaseDirectory}`;
  return new File(directory, dbName + suffix);
}

export async function vaultExists() {
  if (await SecureStore.getItemAsync(eraseKey, secure)) await finishErase();
  return (await SecureStore.getItemAsync(wrappedKey, secure)) !== null;
}

export async function readVaultLockDelay() {
  const saved = await SecureStore.getItemAsync(lockDelayKey, secure);
  return readLockDelay(saved === null ? undefined : Number(saved));
}

export async function saveVaultLockDelay(delay: LockDelay) {
  await SecureStore.setItemAsync(lockDelayKey, String(delay), secure);
}

async function finishErase() {
  if (vaultDatabaseFile().exists) await deleteDatabaseAsync(dbName);
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    const sidecar = vaultDatabaseFile(suffix);
    if (sidecar.exists) sidecar.delete();
  }
  const pdfCache = new Directory(Paths.cache, "bearing-pdf");
  if (pdfCache.exists) pdfCache.delete();
  for (const file of Paths.cache.list()) {
    if (file instanceof File && /^bearing-\d+\.bearing$/.test(file.name)) file.delete();
  }
  await SecureStore.deleteItemAsync(biometricKey, auth);
  await SecureStore.deleteItemAsync(retryKey, secure);
  await SecureStore.deleteItemAsync(wrappedKey, secure);
  await SecureStore.deleteItemAsync(eraseKey, secure);
}

export class MobileVault {
  private db: SQLiteDatabase | undefined;
  private key: string | undefined;

  constructor(private readonly timing?: VaultTiming) {}

  private async open(key: string) {
    if (!/^[0-9a-f]{64}$/.test(key)) throw new Error("Invalid vault key.");
    const db = await timeVaultStep(this.timing, "open database", () => openDatabaseAsync(dbName, { useNewConnection: true }));
    try {
      const cipher = await db.getFirstAsync<{ cipher_version: string }>("PRAGMA cipher_version");
      if (!cipher?.cipher_version) throw new Error("This build requires SQLCipher.");
      await db.execAsync(`PRAGMA key = "x'${key}'";`);
      await timeVaultStep(this.timing, "first encrypted read", () => db.getFirstAsync("SELECT count(*) FROM sqlite_master"));
      const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
      if (version?.user_version === 0) {
        await timeVaultStep(this.timing, "create schema", () => db.execAsync(
          "BEGIN; CREATE TABLE records (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL); PRAGMA user_version = 1; COMMIT;"));
      } else if (version?.user_version !== 1) throw new Error("Unsupported vault schema.");
      this.db = db;
      this.key = key;
    } catch (error) {
      await db.closeAsync();
      throw error;
    }
  }

  async setup(passphrase: string) {
    if (passphrase.length < 12) throw new Error("Use at least 12 characters.");
    if (await vaultExists()) throw new Error("A vault already exists.");
    if (vaultDatabaseFile().exists) throw new Error("The vault database exists but its recovery key is unavailable.");
    const bytes = await getRandomBytesAsync(32);
    const key = bytesToHex(bytes);
    bytes.fill(0);
    const wrapped = await timeVaultStep(this.timing, "wrap key total", () => seal(key, passphrase, "key", getRandomBytesAsync, deriveNativeKey, this.timing));
    // Persist recovery material before creating a database so setup can resume after interruption.
    await timeVaultStep(this.timing, "write secure store", () => SecureStore.setItemAsync(wrappedKey, wrapped, secure));
    await this.open(key);
  }

  async unlock(passphrase: string) {
    if (await SecureStore.getItemAsync(eraseKey, secure)) throw new Error("Restart Bearing to finish erasing the vault.");
    await this.open(await this.readPassphraseKey(passphrase));
  }

  private async readPassphraseKey(passphrase: string) {
    const wrapped = await timeVaultStep(this.timing, "read secure store", () => SecureStore.getItemAsync(wrappedKey, secure));
    if (!wrapped) throw new Error("Create a vault first.");
    const retry = Number(await SecureStore.getItemAsync(retryKey, secure)) || 0;
    if (retry > Date.now()) throw new Error("Wait a few seconds before trying again.");
    requireNativeKdf();
    let key: string;
    try {
      key = await timeVaultStep(this.timing, "unwrap key total", () => unseal(wrapped, passphrase, "key", deriveNativeKey, this.timing));
    } catch {
      await SecureStore.setItemAsync(retryKey, String(Date.now() + 5000), secure);
      throw new Error("Could not unlock with that passphrase.");
    }
    await SecureStore.deleteItemAsync(retryKey, secure);
    return key;
  }

  async changePassphrase(current: string, next: string) {
    const key = this.key;
    if (!key) throw new Error("Unlock first.");
    if (next.length < 12) throw new Error("Use at least 12 characters for the new passphrase.");
    if (current === next) throw new Error("Choose a different passphrase.");
    if (await this.readPassphraseKey(current) !== key) throw new Error("Could not verify the vault key.");
    const wrapped = await seal(key, next, "key", getRandomBytesAsync, deriveNativeKey);
    await SecureStore.setItemAsync(wrappedKey, wrapped, secure);
  }

  async unlockWithBiometrics() {
    if (await SecureStore.getItemAsync(eraseKey, secure)) throw new Error("Restart Bearing to finish erasing the vault.");
    const key = await timeVaultStep(this.timing, "biometric prompt and key read", () => SecureStore.getItemAsync(biometricKey, auth));
    if (!key) throw new Error("Biometric unlock is unavailable. Use your passphrase.");
    await this.open(key);
  }

  async enableBiometrics() {
    if (!this.key) throw new Error("Unlock first.");
    if (!SecureStore.canUseBiometricAuthentication()) throw new Error("Set up biometrics on this device first.");
    await SecureStore.setItemAsync(biometricKey, this.key, auth);
  }

  async lock() {
    this.key = undefined;
    const db = this.db;
    this.db = undefined;
    await db?.closeAsync();
  }

  async erase() {
    this.requireDb();
    await SecureStore.setItemAsync(eraseKey, "pending", secure);
    await this.lock();
    await finishErase();
  }

  private requireDb() {
    if (!this.db) throw new Error("Unlock first.");
    return this.db;
  }

  async count() {
    return (await this.requireDb().getFirstAsync<{ count: number }>("SELECT count(*) AS count FROM records"))!.count;
  }

  async put(record: VaultRecord) {
    readSnapshot(JSON.stringify({ version: 1, records: [record] }));
    await this.requireDb().runAsync("INSERT INTO records (id, value) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
      record.id, record.value);
  }

  async get(id: string) {
    return (await this.requireDb().getFirstAsync<{ value: string }>("SELECT value FROM records WHERE id = ?", id))?.value;
  }

  async webProfiles() {
    return this.requireDb().getAllAsync<VaultRecord>(
      "SELECT id, value FROM records WHERE id LIKE 'web-profile:%' ORDER BY id",
    );
  }

  async export(passphrase: string) {
    if (passphrase.length < 12) throw new Error("Use at least 12 characters for the backup passphrase.");
    const records = await this.requireDb().getAllAsync<VaultRecord>("SELECT id, value FROM records ORDER BY id");
    return seal(JSON.stringify({ version: 1, records }), passphrase, "backup", getRandomBytesAsync, deriveNativeKey);
  }

  async importWebProfile(raw: string) {
    const record = readWebExport(raw);
    await this.requireDb().runAsync("INSERT INTO records (id, value) VALUES (?, ?)", record.id, record.value);
  }

  async restore(encrypted: string, passphrase: string) {
    const db = this.requireDb();
    requireNativeKdf();
    let plaintext: string;
    try {
      plaintext = await unseal(encrypted, passphrase, "backup", deriveNativeKey);
    } catch {
      throw new Error("Could not read the backup. Check the file and passphrase.");
    }
    const records = readSnapshot(plaintext);
    for (const record of records) if (record.id === workspaceId) parseWorkspace(record.value);
    await replaceRecords(db, records);
  }

  async hasRestoreSnapshot() {
    return (await this.requireDb().getFirstAsync(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='restore_previous'",
    )) !== null;
  }

  async undoRestore() {
    await undoRestore(this.requireDb());
  }
}
