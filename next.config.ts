import type { NextConfig } from "next";
import "./lib/region"; // stops with a clear message when a LEAD_* setting in .env is wrong

const nextConfig: NextConfig = {
  // the desktop app ships a self-contained server (scripts/build-desktop.mjs)
  output: process.env.LOCALLEAD_DESKTOP === "1" ? "standalone" : undefined,
  // the app has no pictures to resize, so it needs no image service and the desktop app no image library (sharp)
  images: { unoptimized: true },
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
