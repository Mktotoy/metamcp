-- Per-endpoint skills: whether /metamcp/<name>/skills serves Agent Skills, and
-- which folder under MCP_SKILLS_ROOT it serves.
--
-- NO ROW MEANS OFF. The table ships empty, so a deploy changes nothing for any
-- endpoint. A 1:1 table rather than columns on endpoints, for the reasons in
-- 0044: the endpoint select lists stay untouched.
--
-- The CHECK repeats the application's rule that a served endpoint has a
-- folder. An image that predates this migration ignores the table, so rolling
-- the application back needs no schema change.
--
-- Idempotent per fork convention. Journal "when" exceeds 0051's.
CREATE TABLE IF NOT EXISTS "endpoint_skills" (
	"endpoint_uuid" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"directory" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'endpoint_skills_endpoint_uuid_fk'
      AND conrelid = '"endpoint_skills"'::regclass
  ) THEN
    ALTER TABLE "endpoint_skills"
      ADD CONSTRAINT "endpoint_skills_endpoint_uuid_fk"
      FOREIGN KEY ("endpoint_uuid") REFERENCES "endpoints"("uuid") ON DELETE CASCADE;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'endpoint_skills_directory_check'
      AND conrelid = '"endpoint_skills"'::regclass
  ) THEN
    ALTER TABLE "endpoint_skills"
      ADD CONSTRAINT "endpoint_skills_directory_check"
      CHECK (NOT "enabled" OR "directory" IS NOT NULL);
  END IF;
END $$;
