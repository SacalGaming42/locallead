/**
 * Is this the Windows app (desktop/) rather than `npm run app`? Its users have no terminal, .env or npm, so messages
 * point them to the app's menu instead. The browser gets the answer from /region.js. Client-safe.
 */
declare global {
  var __LOCALLEAD_DESKTOP__: boolean | undefined;
}

export const IS_DESKTOP = typeof window === "undefined" ? process.env.LEAD_DESKTOP === "1" : globalThis.__LOCALLEAD_DESKTOP__ === true;
