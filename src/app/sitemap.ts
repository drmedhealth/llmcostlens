import type { MetadataRoute } from "next";

import { SITE } from "@/lib/config/site";
import { PAGE_ROUTES } from "@/lib/config/routes";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", ...PAGE_ROUTES].map((route) => ({
    url: `${SITE.url}${route}`,
    changeFrequency: route === "" ? "daily" : "weekly",
    priority: route === "" ? 1 : 0.7,
  }));
}
