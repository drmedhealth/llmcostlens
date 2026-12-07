import type { NextConfig } from "next";

/**
 * LLMCostLens is fully client-side: it is exported as static HTML/JS into `out/`, reads the data
 * snapshot from `public/data/`, and talks to OpenRouter and AI providers directly from the browser
 * (BYOK). There is no LLMCostLens server.
 * Security headers (including the CSP) are set by the host; see `render.yaml`.
 */
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
