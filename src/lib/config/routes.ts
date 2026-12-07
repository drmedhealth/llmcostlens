/** Every page route, used by the sitemap, the header nav and render.yaml rewrites (tested). */
export const PAGE_ROUTES = [
  "/models",
  "/companies",
  "/cost",
  "/compare",
  "/lifecycle",
  "/insights",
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

export const NAV = [
  { href: "/", label: "Overview" },
  { href: "/models", label: "Models" },
  { href: "/companies", label: "Companies" },
  { href: "/cost", label: "Cost" },
  { href: "/compare", label: "Compare" },
  { href: "/lifecycle", label: "Lifecycle" },
  { href: "/insights", label: "Insights" },
  { href: "/sources", label: "Sources" },
  { href: "/terrain", label: "Terrain" },
  { href: "/disclosures", label: "Disclosures" },
  { href: "/analyst", label: "Analyst" },
  { href: "/methodology", label: "Method" },
] as const;
