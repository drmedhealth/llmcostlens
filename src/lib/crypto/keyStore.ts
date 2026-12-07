/**
 * Encrypted, browser-only storage for provider API keys.
 *
 * - A random AES-GCM 256-bit key is generated on this device with Web Crypto,
 *   marked non-extractable, and stored as a CryptoKey object in IndexedDB.
 *   Script on this origin can use it to encrypt/decrypt but can never read its raw bytes.
 * - API keys are encrypted with a fresh 96-bit IV each time and the ciphertext
 *   is stored in localStorage.
 * - Nothing here is ever sent to a server. Keys go straight from the browser to
 *   the provider the user picked.
 */
import { z } from "zod";

import { STORES, withStore } from "@/lib/db/database";
import { ProviderIdSchema, type ProviderId } from "@/lib/ai/ids";

export const KEY_STORAGE_KEY = "llmcostlens.apiKeys.v1";
const DEVICE_KEY_ID = "device-key-v1";

const EncryptedSecretSchema = z.object({ iv: z.string(), ct: z.string() });
export type EncryptedSecret = z.infer<typeof EncryptedSecretSchema>;
const VaultSchema = z.partialRecord(ProviderIdSchema, EncryptedSecretSchema);
type Vault = z.infer<typeof VaultSchema>;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function isSecureStorageAvailable(): boolean {
  return (
    typeof crypto !== "undefined" &&
    typeof crypto.subtle !== "undefined" &&
    typeof indexedDB !== "undefined" &&
    typeof localStorage !== "undefined"
  );
}

function isCryptoKey(value: unknown): value is CryptoKey {
  return (
    typeof value === "object" &&
    value !== null &&
    "algorithm" in value &&
    "usages" in value &&
    (value as { type?: unknown }).type === "secret"
  );
}

async function getDeviceKey(create: boolean): Promise<CryptoKey | null> {
  const existing = await withStore<unknown>(STORES.secrets, "readonly", (os) =>
    os.get(DEVICE_KEY_ID),
  );
  if (isCryptoKey(existing)) return existing;
  if (!create) return null;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  await withStore(STORES.secrets, "readwrite", (os) => os.put(key, DEVICE_KEY_ID));
  return key;
}

export async function encryptSecret(plaintext: string, key: CryptoKey): Promise<EncryptedSecret> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

export async function decryptSecret(secret: EncryptedSecret, key: CryptoKey): Promise<string> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(secret.iv) },
    key,
    fromBase64(secret.ct),
  );
  return new TextDecoder().decode(plain);
}

function readVault(): Vault {
  try {
    const raw = localStorage.getItem(KEY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = VaultSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function writeVault(vault: Vault): void {
  if (Object.keys(vault).length === 0) localStorage.removeItem(KEY_STORAGE_KEY);
  else localStorage.setItem(KEY_STORAGE_KEY, JSON.stringify(vault));
}

export async function saveApiKey(provider: ProviderId, apiKey: string): Promise<void> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await removeApiKey(provider);
    return;
  }
  const key = await getDeviceKey(true);
  if (!key) throw new Error("Could not create a device encryption key.");
  const vault = readVault();
  vault[provider] = await encryptSecret(trimmed, key);
  writeVault(vault);
}

/** Returns the decrypted key, or null if none is stored or it can't be decrypted. */
export async function loadApiKey(provider: ProviderId): Promise<string | null> {
  const secret = readVault()[provider];
  if (!secret) return null;
  const key = await getDeviceKey(false);
  if (!key) return null;
  try {
    return await decryptSecret(secret, key);
  } catch {
    return null;
  }
}

export async function removeApiKey(provider: ProviderId): Promise<void> {
  const vault = readVault();
  delete vault[provider];
  writeVault(vault);
}

/** Providers that currently have an encrypted key stored. */
export function listStoredProviders(): ProviderId[] {
  return Object.keys(readVault()).filter(
    (id): id is ProviderId => ProviderIdSchema.safeParse(id).success,
  );
}

/** Removes every stored key and destroys the device key, making old ciphertext unreadable. */
export async function clearAllApiKeys(): Promise<void> {
  localStorage.removeItem(KEY_STORAGE_KEY);
  await withStore(STORES.secrets, "readwrite", (os) => os.delete(DEVICE_KEY_ID));
}
