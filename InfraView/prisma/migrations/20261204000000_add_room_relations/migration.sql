ALTER TABLE "racks" ADD COLUMN "locationId" TEXT;
ALTER TABLE "switches" ADD COLUMN "locationId" TEXT;
ALTER TABLE "patch_panels" ADD COLUMN "locationId" TEXT;
ALTER TABLE "network_points" ADD COLUMN "locationId" TEXT;

ALTER TABLE "racks"
  ADD CONSTRAINT "racks_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "infrastructure_locations"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "switches"
  ADD CONSTRAINT "switches_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "infrastructure_locations"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "patch_panels"
  ADD CONSTRAINT "patch_panels_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "infrastructure_locations"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "network_points"
  ADD CONSTRAINT "network_points_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "infrastructure_locations"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "racks_locationId_idx" ON "racks"("locationId");
CREATE INDEX "switches_locationId_idx" ON "switches"("locationId");
CREATE INDEX "patch_panels_locationId_idx" ON "patch_panels"("locationId");
CREATE INDEX "network_points_locationId_idx" ON "network_points"("locationId");

UPDATE "racks" r
SET "locationId" = l."id"
FROM "infrastructure_locations" l
WHERE r."location" IS NOT NULL
  AND r."ownerId" = l."ownerId"
  AND r."location" = l."name";

UPDATE "switches" s
SET "locationId" = r."locationId"
FROM "racks" r
WHERE s."rackId" = r."id";

UPDATE "patch_panels" p
SET "locationId" = r."locationId"
FROM "racks" r
WHERE p."rackId" = r."id";

UPDATE "network_points" n
SET "locationId" = l."id"
FROM "infrastructure_locations" l
WHERE n."location" IS NOT NULL
  AND n."ownerId" = l."ownerId"
  AND n."location" = l."name";

ALTER TYPE "CableCategory" ADD VALUE IF NOT EXISTS 'CAT5';
CREATE TYPE "TestMode" AS ENUM ('PERMANENT_LINK', 'CHANNEL');
ALTER TABLE "certification_tests" ADD COLUMN "cableCategory" "CableCategory";
ALTER TABLE "certification_tests" ADD COLUMN "testMode" "TestMode";
ALTER TABLE "certification_tests" ADD COLUMN "lengthM" DOUBLE PRECISION;
ALTER TABLE "certification_tests" ADD COLUMN "standard" TEXT;
ALTER TABLE "certification_tests" ADD COLUMN "failReasons" TEXT;
