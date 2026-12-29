/** Writes the countries the desktop app offers on first start (used by scripts/build-desktop.mjs). */
import { writeFileSync } from "node:fs";
import { COUNTRY_CODES, resolveRegion } from "../lib/region";

for (const c of COUNTRY_CODES) resolveRegion({ LEAD_COUNTRY: c }); // throws if one wouldn't start
writeFileSync("desktop/countries.json", JSON.stringify(COUNTRY_CODES) + "\n");
