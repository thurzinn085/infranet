ALTER TABLE "users"
ADD COLUMN IF NOT EXISTS "isDeveloper" BOOLEAN NOT NULL DEFAULT false;

UPDATE "users"
SET "isDeveloper" = true
WHERE "id" = (
  SELECT "id"
  FROM "users"
  WHERE "role" = 'ADMIN'
  ORDER BY "createdAt" ASC
  LIMIT 1
)
AND NOT EXISTS (
  SELECT 1
  FROM "users"
  WHERE "isDeveloper" = true
);
