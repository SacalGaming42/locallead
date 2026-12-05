-- CreateTable
CREATE TABLE "Activity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "outcome" TEXT,
    "connected" BOOLEAN NOT NULL DEFAULT false,
    "durationSec" INTEGER,
    "callbackAt" DATETIME,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Activity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Lead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessName" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "neighborhood" TEXT,
    "address" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "googleMapsUrl" TEXT NOT NULL,
    "websiteUrl" TEXT,
    "websiteStatus" TEXT NOT NULL,
    "rating" REAL,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "opportunityScore" INTEGER NOT NULL DEFAULT 0,
    "crmStatus" TEXT NOT NULL DEFAULT 'NEW',
    "callNotes" TEXT,
    "lastContactedAt" DATETIME,
    "lastOutcome" TEXT,
    "phoneStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "phoneVerifiedAt" DATETIME,
    "doNotCall" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Lead" ("address", "businessName", "callNotes", "category", "city", "createdAt", "crmStatus", "googleMapsUrl", "id", "lastContactedAt", "neighborhood", "opportunityScore", "phone", "rating", "reviewCount", "updatedAt", "websiteStatus", "websiteUrl") SELECT "address", "businessName", "callNotes", "category", "city", "createdAt", "crmStatus", "googleMapsUrl", "id", "lastContactedAt", "neighborhood", "opportunityScore", "phone", "rating", "reviewCount", "updatedAt", "websiteStatus", "websiteUrl" FROM "Lead";
DROP TABLE "Lead";
ALTER TABLE "new_Lead" RENAME TO "Lead";
CREATE UNIQUE INDEX "Lead_googleMapsUrl_key" ON "Lead"("googleMapsUrl");
CREATE INDEX "Lead_category_idx" ON "Lead"("category");
CREATE INDEX "Lead_websiteStatus_idx" ON "Lead"("websiteStatus");
CREATE INDEX "Lead_crmStatus_idx" ON "Lead"("crmStatus");
CREATE INDEX "Lead_phone_idx" ON "Lead"("phone");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Activity_leadId_createdAt_idx" ON "Activity"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "Activity_type_createdAt_idx" ON "Activity"("type", "createdAt");

-- Backfill: one CALL activity per lead that was already contacted before the activity log existed,
-- so the timeline and Calls log are not empty for existing data. Outcome is inferred from crmStatus.
INSERT INTO "Activity" ("id", "leadId", "type", "outcome", "connected", "toStatus", "createdAt")
SELECT
    lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' ||
    substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
    "id",
    'CALL',
    CASE "crmStatus"
        WHEN 'CALLED_NO_ANSWER' THEN 'NO_ANSWER'
        WHEN 'INTERESTED' THEN 'INTERESTED'
        WHEN 'MEETING_BOOKED' THEN 'MEETING_BOOKED'
        WHEN 'NOT_INTERESTED' THEN 'NOT_INTERESTED'
        WHEN 'QUEUED' THEN 'CALLBACK'
    END,
    CASE WHEN "crmStatus" = 'CALLED_NO_ANSWER' THEN false ELSE true END,
    "crmStatus",
    "lastContactedAt"
FROM "Lead"
WHERE "lastContactedAt" IS NOT NULL
  AND "crmStatus" IN ('CALLED_NO_ANSWER', 'INTERESTED', 'MEETING_BOOKED', 'NOT_INTERESTED', 'QUEUED');

UPDATE "Lead"
SET "lastOutcome" = (SELECT "outcome" FROM "Activity" a WHERE a."leadId" = "Lead"."id" ORDER BY a."createdAt" DESC LIMIT 1)
WHERE EXISTS (SELECT 1 FROM "Activity" a WHERE a."leadId" = "Lead"."id");
