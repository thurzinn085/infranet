ALTER TABLE "users"
ADD COLUMN "isDeveloper" BOOLEAN NOT NULL DEFAULT false;

UPDATE "users"
SET "isDeveloper" = true
WHERE "id" = (
  SELECT "id"
  FROM "users"
  WHERE "role" = 'ADMIN'
  ORDER BY "createdAt" ASC
  LIMIT 1
);
