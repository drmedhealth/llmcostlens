import { beforeEach, describe, expect, it } from "vitest";

import { resetDatabaseConnection } from "@/lib/db/database";

import {
  KEY_STORAGE_KEY,
  clearAllApiKeys,
  decryptSecret,
  encryptSecret,
  listStoredProviders,
  loadApiKey,
  removeApiKey,
  saveApiKey,
} from "./keyStore";

beforeEach(async () => {
  localStorage.clear();
  await clearAllApiKeys();
  await resetDatabaseConnection();
});

describe("keyStore", () => {
  it("never stores the key in plaintext", async () => {
    await saveApiKey("anthropic", "sk-ant-secret-value");
    const raw = localStorage.getItem(KEY_STORAGE_KEY) ?? "";
    expect(raw).not.toContain("sk-ant-secret-value");
    expect(JSON.parse(raw)).toHaveProperty("anthropic.iv");
    expect(JSON.parse(raw)).toHaveProperty("anthropic.ct");
  });

  it("round-trips keys per provider", async () => {
    await saveApiKey("anthropic", "  sk-ant-1  ");
    await saveApiKey("openai", "sk-2");
    expect(await loadApiKey("anthropic")).toBe("sk-ant-1");
    expect(await loadApiKey("openai")).toBe("sk-2");
    expect(await loadApiKey("gemini")).toBeNull();
    expect(listStoredProviders().sort()).toEqual(["anthropic", "openai"]);
  });

  it("uses a fresh IV for every encryption", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
    const a = await encryptSecret("same", key);
    const b = await encryptSecret("same", key);
    expect(a.iv).not.toBe(b.iv);
    expect(await decryptSecret(a, key)).toBe("same");
  });

  it("removes a single key, and an empty save removes it too", async () => {
    await saveApiKey("anthropic", "a");
    await saveApiKey("openai", "b");
    await removeApiKey("anthropic");
    await saveApiKey("openai", "   ");
    expect(listStoredProviders()).toEqual([]);
  });

  it("clearing destroys the device key so old ciphertext is unreadable", async () => {
    await saveApiKey("anthropic", "a");
    const ciphertext = localStorage.getItem(KEY_STORAGE_KEY);
    await clearAllApiKeys();
    expect(localStorage.getItem(KEY_STORAGE_KEY)).toBeNull();
    localStorage.setItem(KEY_STORAGE_KEY, ciphertext ?? "");
    expect(await loadApiKey("anthropic")).toBeNull();
  });

  it("ignores corrupted storage", async () => {
    localStorage.setItem(KEY_STORAGE_KEY, "{not json");
    expect(listStoredProviders()).toEqual([]);
    expect(await loadApiKey("anthropic")).toBeNull();
  });
});
