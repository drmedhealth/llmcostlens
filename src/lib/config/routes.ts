/** Every page route, used by the sitemap, the header nav and render.yaml rewrites (tested). */
export const PAGE_ROUTES = [
  "/models",
  "/companies",
  "/cost",
  "/compare",
  "/lifecycle",
  "/insights",
  "/tasks",
  "/my-usage",
  "/sources",
  "/terrain",
  "/disclosures",
  "/methodology",
  "/analyst",
  "/settings",
  "/support",
  "/privacy",
  "/terms",
] as const;

/**
 * Header navigation. `primary` links sit in the desktop bar; the rest go in its "More" menu.
 * The mobile menu sheet lists every link.
 */
export const NAV = [
  { href: "/", label: "Overview", primary: true },
  { href: "/models", label: "Models", primary: true },
  { href: "/companies", label: "Companies", primary: true },
  { href: "/cost", label: "Cost", primary: true },
  { href: "/insights", label: "Insights", primary: true },
  { href: "/tasks", label: "Tasks", primary: true },
  { href: "/my-usage", label: "My usage", primary: true },
  { href: "/terrain", label: "Terrain", primary: true },
  { href: "/lifecycle", label: "Lifecycle", primary: false },
  { href: "/compare", label: "Compare", primary: false },
  { href: "/sources", label: "Sources", primary: false },
  { href: "/disclosures", label: "Disclosures", primary: false },
  { href: "/methodology", label: "Methodology", primary: false },
  { href: "/analyst", label: "Analyst", primary: false },
] as const;

export type NavItem = (typeof NAV)[number];
