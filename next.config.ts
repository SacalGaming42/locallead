import type { NextConfig } from "next";
import { REGION, regionEnv } from "./lib/region";

const nextConfig: NextConfig = {
  // LEAD_* from .env, checked and with defaults filled in, for the server and the browser alike
  env: regionEnv(REGION),
  // No other site may show LocalLead in a frame: with no login, a hidden frame could trick you into clicking
  // Delete or Import here while you think you're clicking on that site. X-Frame-Options is for old browsers.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    },
  ],
  cacheComponents: true,
  partialPrefetching: true,
  // headless browser stays a real Node dependency, never bundled
  serverExternalPackages: ["playwright", "playwright-core"],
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
