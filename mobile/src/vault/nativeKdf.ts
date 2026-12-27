import { requireOptionalNativeModule } from "expo";
import type { VaultKdf } from "./envelope";

const nativeKdf = requireOptionalNativeModule<{ derive(password: number[], salt: number[]): Promise<number[]> }>("BearingKdf");

export function requireNativeKdf() {
  if (!nativeKdf) throw new Error("Rebuild the Bearing development client to enable vault key derivation.");
  return nativeKdf;
}

export const deriveNativeKey: VaultKdf = async (password, salt) => {
  const module = requireNativeKdf();
  const passwordBytes = Array.from(password);
  try {
    const key = await module.derive(passwordBytes, Array.from(salt));
    try {
      if (key.length !== 32 || key.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
        throw new Error("Vault key derivation failed.");
      }
      return Uint8Array.from(key);
    } finally {
      key.fill(0);
    }
  } finally {
    passwordBytes.fill(0);
  }
};
