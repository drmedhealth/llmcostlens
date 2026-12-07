import { describe, expect, it } from "vitest";

import { isConfiguredLink, SUPPORT, supportLinks } from "./support";

describe("SUPPORT", () => {
  it("keeps the official crypto addresses exactly", () => {
    expect(SUPPORT.btc).toBe("bc1q9zzd3725w54uxh6wuty4cw2ua0myk8m42hr86t");
    expect(SUPPORT.eth).toBe("0xDaE66ac4dB7FF14EE7ceEEBaAa6d5a916fB30E0d");
  });

  it("points at the official donation pages", () => {
    expect(SUPPORT.githubSponsors).toBe("https://github.com/sponsors/drmedhealth");
    expect(SUPPORT.kofi).toBe("https://ko-fi.com/drnileshlp");
    expect(SUPPORT.buyMeACoffee).toBe("https://buymeacoffee.com/drnileshlp");
  });

  it("shows every configured button", () => {
    expect(supportLinks().map((l) => l.id)).toEqual(["githubSponsors", "kofi", "buyMeACoffee"]);
  });

  it("hides buttons that still hold a placeholder username", () => {
    expect(isConfiguredLink("https://ko-fi.com/KOFI_USERNAME")).toBe(false);
    const fork = {
      ...SUPPORT,
      kofi: "https://ko-fi.com/KOFI_USERNAME",
      buyMeACoffee: "https://buymeacoffee.com/BMC_USERNAME",
    };
    expect(supportLinks(fork).map((l) => l.id)).toEqual(["githubSponsors"]);
  });
});
