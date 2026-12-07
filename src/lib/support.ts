/**
 * Donation links and addresses. The crypto addresses are asserted exactly by a
 * unit test so a fork or typo can't silently change them.
 */
export const SUPPORT = {
  githubSponsors: "https://github.com/sponsors/drmedhealth",
  kofi: "https://ko-fi.com/drnileshlp",
  buyMeACoffee: "https://buymeacoffee.com/drnileshlp",
  btc: "bc1q9zzd3725w54uxh6wuty4cw2ua0myk8m42hr86t",
  eth: "0xDaE66ac4dB7FF14EE7ceEEBaAa6d5a916fB30E0d",
} as const;

/** Placeholder usernames left in a fresh fork; links containing them are hidden. */
const PLACEHOLDERS = ["KOFI_USERNAME", "BMC_USERNAME"] as const;

/** True when a donation link has a real username (not a placeholder). */
export function isConfiguredLink(url: string): boolean {
  return url.trim().length > 0 && !PLACEHOLDERS.some((p) => url.includes(p));
}

export interface SupportLink {
  id: "githubSponsors" | "kofi" | "buyMeACoffee";
  label: string;
  href: string;
}

/** Donation buttons to show, skipping any that still hold a placeholder. */
export function supportLinks(
  config: typeof SUPPORT | Record<keyof typeof SUPPORT, string> = SUPPORT,
): SupportLink[] {
  const links: SupportLink[] = [
    { id: "githubSponsors", label: "GitHub Sponsors", href: config.githubSponsors },
    { id: "kofi", label: "Ko-fi", href: config.kofi },
    { id: "buyMeACoffee", label: "Buy Me a Coffee", href: config.buyMeACoffee },
  ];
  return links.filter((link) => isConfiguredLink(link.href));
}
