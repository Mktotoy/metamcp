-- Namespace includes: a namespace can include other namespaces and mount every
-- server they mount.
--
-- WHAT THIS ADDS. One row per (parent, child) pair in "namespace_includes", and
-- two flags on "namespace_server_mappings":
--
--   inherited      the mount exists only because an included namespace mounts
--                  the server. It is added, switched and removed with it.
--   inherited_off  an inherited mount that is INACTIVE because no included
--                  namespace has the server ACTIVE, as opposed to INACTIVE
--                  because someone switched it off here. Only the first kind
--                  comes back on by itself.
--
-- WHY THE MOUNTS ARE WRITTEN OUT rather than resolved at read time. The tool
-- filter, the routing, the owner rules and the removal rules all read
-- "namespace_server_mappings" for one namespace. Keeping an inherited mount as
-- an ordinary row there means none of them has a second place to look, and
-- none can miss it. db/repositories/namespace-includes.repo keeps the rows in
-- step, inside the transaction of the write that changed them.
--
-- Cycles are refused by that repository under a lock; the CHECK only covers a
-- namespace that includes itself.
--
-- ADDITIVE. Both flags default to false, so every existing mount stays a direct
-- one. An image that predates this migration ignores the table and the flags
-- and serves the inherited mounts as direct ones, so rolling the application
-- back needs no schema change.
--
-- No GRANT: new tables inherit the runtime role's default privileges.
--
-- Idempotent per fork convention. Journal "when" exceeds 0048's.
CREATE TABLE IF NOT EXISTS "namespace_includes" (
  "parent_namespace_uuid" uuid NOT NULL REFERENCES "namespaces" ("uuid") ON DELETE CASCADE,
  "child_namespace_uuid" uuid NOT NULL REFERENCES "namespaces" ("uuid") ON DELETE CASCADE,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "namespace_includes_pk" PRIMARY KEY ("parent_namespace_uuid", "child_namespace_uuid"),
  CONSTRAINT "namespace_includes_not_self_check" CHECK ("parent_namespace_uuid" <> "child_namespace_uuid")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "namespace_includes_child_idx"
  ON "namespace_includes" ("child_namespace_uuid");
--> statement-breakpoint
ALTER TABLE "namespace_server_mappings"
  ADD COLUMN IF NOT EXISTS "inherited" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE "namespace_server_mappings"
  ADD COLUMN IF NOT EXISTS "inherited_off" boolean NOT NULL DEFAULT false;
