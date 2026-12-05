-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'CALL',
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "dueAt" DATETIME NOT NULL,
    "note" TEXT,
    "sourceActivityId" TEXT,
    "completedByActivityId" TEXT,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Task_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Task_sourceActivityId_fkey" FOREIGN KEY ("sourceActivityId") REFERENCES "Activity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Task_status_dueAt_idx" ON "Task"("status", "dueAt");

-- CreateIndex
CREATE INDEX "Task_leadId_status_idx" ON "Task"("leadId", "status");

-- Backfill: every lead already in the call queue (QUEUED, not do-not-call) gets one open CALL task.
-- If its latest call was a CALLBACK with a time, the task is due then (HIGH, linked to that call);
-- otherwise it is due now. DateTimes are stored as epoch milliseconds, like Prisma writes them.
INSERT INTO "Task" ("id", "leadId", "type", "status", "priority", "dueAt", "note", "sourceActivityId", "createdAt", "updatedAt")
SELECT
    lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' ||
    substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
    l."id",
    'CALL',
    'SCHEDULED',
    CASE WHEN cb."callbackAt" IS NOT NULL THEN 'HIGH' ELSE 'MEDIUM' END,
    COALESCE(cb."callbackAt", CAST(strftime('%s', 'now') AS INTEGER) * 1000),
    CASE WHEN cb."callbackAt" IS NOT NULL THEN 'Callback requested' ELSE 'Queued for a call' END,
    CASE WHEN cb."callbackAt" IS NOT NULL THEN cb."id" END,
    CAST(strftime('%s', 'now') AS INTEGER) * 1000,
    CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM "Lead" l
LEFT JOIN "Activity" cb ON cb."id" = (
    SELECT a."id" FROM "Activity" a
    WHERE a."leadId" = l."id" AND a."type" = 'CALL'
    ORDER BY a."createdAt" DESC LIMIT 1
) AND cb."outcome" = 'CALLBACK'
WHERE l."crmStatus" = 'QUEUED' AND l."doNotCall" = false;
