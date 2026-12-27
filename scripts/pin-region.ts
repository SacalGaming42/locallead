/**
 * Import this first in checks and demo data: their fixtures are Bucharest businesses, so they run
 * with the default region whatever .env says. (Blank means default, and stops .env filling it in.)
 */
for (const k of ["LEAD_COUNTRY", "LEAD_TIME_ZONE", "LEAD_CURRENCY", "LEAD_CITY", "LEAD_AREAS"]) process.env[k] = "";
