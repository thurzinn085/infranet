WITH ranked_developers AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "id" ASC) AS position
  FROM "users"
  WHERE "isDeveloper" = true
)
UPDATE "users"
SET "isDeveloper" = false
WHERE "id" IN (
  SELECT "id"
  FROM ranked_developers
  WHERE position > 1
);

CREATE UNIQUE INDEX IF NOT EXISTS "users_single_developer_idx"
ON "users" ("isDeveloper")
WHERE "isDeveloper" = true;

CREATE OR REPLACE FUNCTION prevent_developer_account_demotion()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."isDeveloper" THEN
      RAISE EXCEPTION 'The developer account cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD."isDeveloper"
    AND (NOT NEW."isDeveloper" OR NEW."role" <> 'ADMIN'::"Role") THEN
    RAISE EXCEPTION 'The developer account must remain an administrator';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_developer_account ON "users";

CREATE TRIGGER protect_developer_account
BEFORE UPDATE OR DELETE ON "users"
FOR EACH ROW
EXECUTE FUNCTION prevent_developer_account_demotion();
