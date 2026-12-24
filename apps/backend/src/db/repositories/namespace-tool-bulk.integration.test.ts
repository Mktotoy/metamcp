/**
 * Bulk tool status on a real database (namespace-tool-bulk.repo): what each
 * filter selects, tools with no row, and settings made by hand against the
 * included namespaces.
 *
 * GATING: opt-in via TEST_DATABASE_URL, never DATABASE_URL.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { INTEGRATION_DB_LOCK_KEY } from "./integration-db-lock";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

type Repos = typeof import("./index");
type Status = "ACTIVE" | "INACTIVE";

describe.skipIf(!TEST_DATABASE_URL)("bulk tool status (real DB)", () => {
  let db: typeof import("../index").db;
  let pool: typeof import("../index").pool;
  let repos: Repos;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    ({ db, pool } = await import("../index"));
    repos = await import("./index");
    await db.execute(sql`SELECT pg_advisory_lock(${INTEGRATION_DB_LOCK_KEY})`);
    await wipe();
  });

  const wipe = () =>
    db.execute(sql`TRUNCATE TABLE endpoints, namespaces, mcp_servers CASCADE`);

  afterAll(async () => {
    await wipe();
    await db.execute(
      sql`SELECT pg_advisory_unlock(${INTEGRATION_DB_LOCK_KEY})`,
    );
    await pool.end();
  });

  async function uuidOf(query: ReturnType<typeof sql>): Promise<string> {
    const { rows } = await db.execute<{ uuid: string }>(query);
    if (!rows[0]) throw new Error("insert returned no row");
    return rows[0].uuid;
  }

  const addTool = (serverUuid: string, name: string, annotations?: unknown) =>
    uuidOf(sql`
      INSERT INTO tools (name, tool_schema, mcp_server_uuid, annotations)
      VALUES (${name}, '{"type":"object"}'::jsonb, ${serverUuid},
              ${annotations ? JSON.stringify(annotations) : null}::jsonb)
      RETURNING uuid`);

  // One namespace mounting one server with a read-only, a destructive and a
  // plain tool, all served.
  async function fixture(tag: string) {
    const serverUuid = await uuidOf(sql`
      INSERT INTO mcp_servers (name) VALUES (${"srv-" + tag}) RETURNING uuid`);
    const tools = {
      read_a: await addTool(serverUuid, "read_a", { readOnlyHint: true }),
      delete_b: await addTool(serverUuid, "delete_b", {
        destructiveHint: true,
      }),
      plain_c: await addTool(serverUuid, "plain_c"),
    };
    const { uuid: namespaceUuid } = await repos.namespacesRepository.create({
      name: `bulk-${tag}`,
      mcpServerUuids: [serverUuid],
      user_id: null,
      callerUserId: "nobody",
    });
    return { namespaceUuid, serverUuid, tools };
  }

  async function statuses(namespaceUuid: string) {
    const { rows } = await db.execute<{ name: string; status: Status }>(sql`
      SELECT t.name, m.status FROM namespace_tool_mappings m
      JOIN tools t ON t.uuid = m.tool_uuid
      WHERE m.namespace_uuid = ${namespaceUuid}`);
    return Object.fromEntries(rows.map((row) => [row.name, row.status]));
  }

  const setStatus = (
    input: Parameters<Repos["namespaceToolBulkRepository"]["setStatus"]>[0],
  ) => repos.namespaceToolBulkRepository.setStatus(input);

  it("selects by annotation, name, server, list, or everything", async () => {
    const { namespaceUuid, serverUuid, tools } = await fixture("filters");
    const other = await fixture("other");
    const cases: Array<[Partial<Parameters<typeof setStatus>[0]>, string[]]> = [
      [{}, ["read_a", "delete_b", "plain_c"]],
      [{ access: "read_only" }, ["read_a"]],
      [{ access: "not_read_only" }, ["delete_b", "plain_c"]],
      [{ access: "destructive" }, ["delete_b"]],
      [{ nameIncludes: "DELETE" }, ["delete_b"]],
      [{ nameIncludes: "a_b" }, []], // "_" is a character, not a wildcard
      [{ serverUuid }, ["read_a", "delete_b", "plain_c"]],
      [{ serverUuid: other.serverUuid }, []],
      [{ toolUuids: [tools.plain_c, other.tools.read_a] }, ["plain_c"]],
      [{ access: "read_only", nameIncludes: "delete" }, []],
    ];
    for (const [filters, expected] of cases) {
      await setStatus({ namespaceUuid, status: "ACTIVE" });
      const result = await setStatus({
        namespaceUuid,
        status: "INACTIVE",
        ...filters,
      });
      expect(result).toMatchObject({
        matched: expected.length,
        changed: expected.length,
      });
      const off = Object.entries(await statuses(namespaceUuid))
        .filter(([, status]) => status === "INACTIVE")
        .map(([name]) => name);
      expect(off.sort()).toEqual([...expected].sort());
    }
    expect(Object.values(await statuses(other.namespaceUuid))).toEqual([
      "ACTIVE",
      "ACTIVE",
      "ACTIVE",
    ]);
  });

  it("counts only what changed, and reads this namespace's annotation overrides", async () => {
    const { namespaceUuid, serverUuid, tools } = await fixture("overrides");
    await setStatus({ namespaceUuid, status: "INACTIVE", access: "read_only" });
    expect(
      await setStatus({ namespaceUuid, status: "INACTIVE" }),
    ).toMatchObject({ matched: 3, changed: 2, serverUuids: [serverUuid] });

    await repos.namespaceMappingsRepository.updateToolOverrides({
      namespaceUuid,
      toolUuid: tools.plain_c,
      serverUuid,
      overrideAnnotations: { readOnlyHint: true },
    });
    expect(
      await setStatus({ namespaceUuid, status: "ACTIVE", access: "read_only" }),
    ).toMatchObject({ changed: 2 });
  });

  it("switches off a tool with no row, and never switches one on", async () => {
    const { namespaceUuid, serverUuid } = await fixture("late");
    await addTool(serverUuid, "late_d");
    expect(await setStatus({ namespaceUuid, status: "ACTIVE" })).toMatchObject({
      matched: 3,
      changed: 0,
    });
    expect(await statuses(namespaceUuid)).not.toHaveProperty("late_d");
    await setStatus({ namespaceUuid, status: "INACTIVE" });
    expect(await statuses(namespaceUuid)).toMatchObject({ late_d: "INACTIVE" });
  });

  it("reaches the including namespaces, and wins over them where set", async () => {
    const child = await fixture("child");
    const { uuid: parent } = await repos.namespacesRepository.create({
      name: "bulk-parent",
      mcpServerUuids: [],
      user_id: null,
      callerUserId: "nobody",
    });
    await repos.namespaceIncludesRepository.setIncludes(
      {
        namespaceUuid: parent,
        childUuids: [child.namespaceUuid],
        callerUserId: "nobody",
      },
      "person",
    );
    // Already served: nothing changes, but it is now this namespace's choice.
    await setStatus({
      namespaceUuid: parent,
      status: "ACTIVE",
      access: "read_only",
    });
    const result = await setStatus({
      namespaceUuid: child.namespaceUuid,
      status: "INACTIVE",
    });
    expect(result.affected).toEqual([
      { namespaceUuid: parent, serverUuids: [child.serverUuid] },
    ]);
    expect(await statuses(parent)).toEqual({
      read_a: "ACTIVE",
      delete_b: "INACTIVE",
      plain_c: "INACTIVE",
    });
  });
});
