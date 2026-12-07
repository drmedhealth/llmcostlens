/**
 * Routes that show OpenRouter rankings (/tasks also needs the catalogue for model names). Only these (or a component that reads the dataset) load
 * `/data/rankings.json` and look up OpenRouter's public catalogue. Every other page
 * (privacy, terms, support, settings, methodology, disclosures, 404) makes no data request.
 * A unit test checks that every page route is classified.
 */
export const DATA_ROUTES = [
  "/",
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
  "/analyst",
] as const;

/** Pages that never load the rankings. */
export const STATIC_ROUTES = [
  "/disclosures",
  "/methodology",
  "/settings",
  "/support",
  "/privacy",
  "/terms",
] as const;

/** True for a data route, with or without a trailing slash or `.html` (static hosting). */
export function isDataRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const clean = pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/";
  return (DATA_ROUTES as readonly string[]).includes(clean === "/index" ? "/" : clean);
}
