-- CreateTable
CREATE TABLE "BlockedListing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "googleMapsUrl" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "BlockedListing_googleMapsUrl_key" ON "BlockedListing"("googleMapsUrl");

-- CreateIndex
CREATE INDEX "BlockedListing_phone_idx" ON "BlockedListing"("phone");
