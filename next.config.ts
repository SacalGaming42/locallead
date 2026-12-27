import type { NextConfig } from "next";
import { REGION, regionEnv } from "./lib/region";

const nextConfig: NextConfig = {
  // LEAD_* from .env, checked and with defaults filled in, for the server and the browser alike
  env: regionEnv(REGION),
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
