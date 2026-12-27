import { gcm } from "@noble/ciphers/aes";
import { bytesToHex, hexToBytes } from "@noble/ciphers/utils";

export const maxFileBytes = 2_200_000;
const maxPlainBytes = 1_048_576;
type Purpose = "key" | "backup";
type Random = (length: number) => Uint8Array | Promise<Uint8Array>;
export type VaultTiming = (step: string, elapsedMs: number) => void;
export type VaultKdf = (password: Uint8Array, salt: Uint8Array) => Promise<Uint8Array>;

export async function timeVaultStep<T>(timing: VaultTiming | undefined, step: string, run: () => Promise<T>): Promise<T> {
  if (!timing) return run();
  const started = performance.now();
  try {
    return await run();
  } finally {
    timing(step, performance.now() - started);
  }
}

function encode(value: string): Uint8Array {
  const escaped = encodeURIComponent(value);
  const bytes: number[] = [];
  for (let index = 0; index < escaped.length; index++) {
    if (escaped[index] === "%") {
      bytes.push(Number.parseInt(escaped.slice(index + 1, index + 3), 16));
      index += 2;
    } else bytes.push(escaped.charCodeAt(index));
  }
  return Uint8Array.from(bytes);
}

function decode(bytes: Uint8Array): string {
  return decodeURIComponent(bytesToHex(bytes).replace(/../g, "%$&"));
}

function parameters(purpose: Purpose) {
  return encode("bearing/v1/" + purpose);
}

async function derive(passphrase: string, salt: Uint8Array, kdf: VaultKdf) {
  if (passphrase.length > 256) throw new Error("Passphrase is too long.");
  const bytes = encode(passphrase);
  try {
    return await kdf(bytes, salt);
  } finally {
    bytes.fill(0);
  }
}

export async function seal(value: string, passphrase: string, purpose: Purpose, random: Random, kdf: VaultKdf, timing?: VaultTiming): Promise<string> {
  const plain = encode(value);
  let key: Uint8Array | undefined;
  try {
    if (plain.length > maxPlainBytes) throw new Error("The backup exceeds the current size limit.");
    const salt = await random(16);
    const nonce = await random(12);
    key = await timeVaultStep(timing, "derive key", () => derive(passphrase, salt, kdf));
    const ciphertext = gcm(key, nonce, parameters(purpose)).encrypt(plain);
    return JSON.stringify({ version: 1, purpose, salt: bytesToHex(salt), nonce: bytesToHex(nonce), data: bytesToHex(ciphertext) });
  } finally {
    key?.fill(0);
    plain.fill(0);
  }
}

export async function unseal(value: string, passphrase: string, purpose: Purpose, kdf: VaultKdf, timing?: VaultTiming): Promise<string> {
  if (value.length > maxFileBytes) throw new Error("The backup exceeds the current size limit.");
  const envelope = JSON.parse(value);
  if (!envelope || envelope.version !== 1 || envelope.purpose !== purpose ||
    !isHex(envelope.salt, 32) || !isHex(envelope.nonce, 24) ||
    typeof envelope.data !== "string" || envelope.data.length < 34 ||
    envelope.data.length > (maxPlainBytes + 16) * 2 || envelope.data.length % 2 || !/^[0-9a-f]+$/.test(envelope.data)) {
    throw new Error("Invalid encrypted file.");
  }
  const key = await timeVaultStep(timing, "derive key", () => derive(passphrase, hexToBytes(envelope.salt), kdf));
  let plain: Uint8Array | undefined;
  try {
    plain = gcm(key, hexToBytes(envelope.nonce), parameters(purpose)).decrypt(hexToBytes(envelope.data));
    return decode(plain);
  } finally {
    plain?.fill(0);
    key.fill(0);
  }
}

function isHex(value: unknown, length: number): value is string {
  return typeof value === "string" && value.length === length && /^[0-9a-f]+$/.test(value);
}
