/**
 * Namespace includes against a real Postgres (namespace-includes.repo has the
 * rules):
 *
 *   - including a namespace mounts its servers, at any depth, and a server
 *     added to or taken out of the included one follows by itself;
 *   - a direct mount is never removed or switched by an include;
 *   - a server off in the included namespace is off above it and comes back
 *     with it, unless it was also switched off by hand above;
 *   - a tool the included namespace withholds is withheld above it and follows
 *     it, until it is set by hand above;
 *   - loops, a private namespace in a public one, someone else's namespace and
 *     an owner change that would break an include are refused, nothing written;
 *   - deleting an included namespace takes its servers out of the others;
 *   - two writes that would together close a loop, or miss each other's mount,
 *     run one after the other.
 *
 * GATING: opt-in via TEST_DATABASE_URL, never DATABASE_URL, because this suite
 * TRUNCATEs. See ownership-invariant.integration.test.ts for how to run it.
 */
import { readFileSync } from "node:fs";

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { INTEGRATION_DB_LOCK_KEY } from "./integration-db-lock";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = describe.skipIf(!TEST_DATABASE_URL);

type Repos = typeof import("./index");
type Schema = typeof import("../schema");
let db: Awaited<typeof import("../index")>["db"];
let pool: Awaited<typeof import("../index")>["pool"];
let schema: Schema;
let repos: Repos;

const OWNER_A = "itest-inc-a";
const OWNER_B = "itest-inc-b";

beforeAll(async () => {
  if (!TEST_DATABASE_URL) return;
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  ({ db, pool } = await import("../index"));
  schema = await import("../schema");
  repos = await import("./index");
  await db.execute(
    `SELECT pg_advisory_lock(${INTEGRATION_DB_LOCK_KEY})` as never,
  );
});

async function wipe() {
  await db.execute(
    `TRUNCATE TABLE endpoints, namespaces, mcp_servers CASCADE` as never,
  );
  await db.execute(
    `DELETE FROM "users" WHERE "id" IN ('${OWNER_A}', '${OWNER_B}')` as never,
  );
}

afterAll(async () => {
  if (!TEST_DATABASE_URL || !db) return;
  await wipe();
  await db.execute(
    `SELECT pg_advisory_unlock(${INTEGRATION_DB_LOCK_KEY})` as never,
  );
  await pool.end();
});

beforeEach(async () => {
  if (!TEST_DATABASE_URL) return;
  await wipe();
  await db.insert(schema.usersTable).values(
    [OWNER_A, OWNER_B].map((id) => ({
      id,
      name: id,
      email: `${id}@example.com`,
      emailVerified: true,
    })),
  );
});

async function server(name: string, owner: string | null = null) {
  const [row] = await db
    .insert(schema.mcpServersTable)
    .values({
      name,
      type: "STREAMABLE_HTTP",
      url: "https://example.com/mcp",
      user_id: owner,
    })
    .returning();
  if (!row) throw new Error("insert returned no row");
  return row.uuid;
}

async function tool(serverUuid: string, name: string) {
  const [row] = await db
    .insert(schema.toolsTable)
    .values({
      name,
      mcp_server_uuid: serverUuid,
      toolSchema: { type: "object" },
    })
    .returning();
  if (!row) throw new Error("insert returned no row");
  return row.uuid;
}

async function namespace(
  name: string,
  mcpServerUuids: string[] = [],
  owner: string | null = null,
) {
  return (
    await repos.namespacesRepository.create({
      name,
      mcpServerUuids,
      user_id: owner,
      callerUserId: OWNER_A,
    })
  ).uuid;
}

const include = (parent: string, ...children: string[]) =>
  repos.namespaceIncludesRepository.setIncludes(
    { namespaceUuid: parent, childUuids: children, callerUserId: OWNER_A },
    "person",
  );

const setServers = (uuid: string, name: string, mcpServerUuids: string[]) =>
  repos.namespacesRepository.updateReportingPrevious(
    { uuid, name, mcpServerUuids, callerUserId: OWNER_A },
    "person",
  );

const setStatus = (
  namespaceUuid: string,
  serverUuid: string,
  status: "ACTIVE" | "INACTIVE",
) =>
  repos.namespaceMappingsRepository.updateServerStatus({
    namespaceUuid,
    serverUuid,
    status,
  });

/** What a namespace mounts: server uuid to "STATUS" or "STATUS inherited". */
async function mounts(uuid: string) {
  const rows = await db
    .select()
    .from(schema.namespaceServerMappingsTable)
    .where(eq(schema.namespaceServerMappingsTable.namespace_uuid, uuid));
  return Object.fromEntries(
    rows.map((r) => [
      r.mcp_server_uuid,
      r.inherited ? `${r.status} inherited` : r.status,
    ]),
  );
}

async function toolRow(namespaceUuid: string, toolUuid: string) {
  const table = schema.namespaceToolMappingsTable;
  const [row] = await db
    .select()
    .from(table)
    .where(
      and(
        eq(table.namespace_uuid, namespaceUuid),
        eq(table.tool_uuid, toolUuid),
      ),
    );
  return row;
}

const edges = () => db.select().from(schema.namespaceIncludesTable);

describeIfDb("namespace includes (integration)", () => {
  it("mounts included servers at every depth and follows later changes", async () => {
    const [s1, s2, s3] = [
      await server("s1"),
      await server("s2"),
      await server("s3"),
    ];
    const google = await namespace("google", [s1]);
    const perso = await namespace("perso", [s2]);
    const tout = await namespace("tout");
    await include(tout, perso);
    const linked = await include(perso, google);
    expect(linked.affected.map((a) => a.namespaceUuid)).toEqual([perso, tout]);
    expect(await mounts(tout)).toEqual({
      [s1]: "ACTIVE inherited",
      [s2]: "ACTIVE inherited",
    });

    const added = await setServers(google, "google", [s1, s3]);
    expect(added.affected).toEqual([
      { namespaceUuid: perso, serverUuids: [s3] },
      { namespaceUuid: tout, serverUuids: [s3] },
    ]);
    expect((await mounts(tout))[s3]).toBe("ACTIVE inherited");

    await setServers(google, "google", [s3]);
    expect(await mounts(tout)).toEqual({
      [s2]: "ACTIVE inherited",
      [s3]: "ACTIVE inherited",
    });

    await include(perso);
    expect(await mounts(perso)).toEqual({ [s2]: "ACTIVE" });
    expect(await mounts(tout)).toEqual({ [s2]: "ACTIVE inherited" });
  });

  it("keeps a direct mount through include changes, and a saved list touches direct mounts only", async () => {
    const [s1, s2] = [await server("s1"), await server("s2")];
    const child = await namespace("child", [s1, s2]);
    const parent = await namespace("parent", [s1]);
    await include(parent, child);
    expect(await mounts(parent)).toEqual({
      [s1]: "ACTIVE",
      [s2]: "ACTIVE inherited",
    });

    // Saving without s1 leaves it as an inherited mount; naming s2 does not
    // pin it.
    const saved = await setServers(parent, "parent", [s2]);
    expect(saved.serverUuids).toEqual([s1, s2].sort());
    expect(await mounts(parent)).toEqual({
      [s1]: "ACTIVE inherited",
      [s2]: "ACTIVE inherited",
    });
    await setServers(parent, "parent", []);
    expect(Object.keys(await mounts(parent))).toHaveLength(2);

    const other = await namespace("other", [s1]);
    await include(other, child);
    await setServers(child, "child", []);
    expect(await mounts(parent)).toEqual({});
    expect(await mounts(other)).toEqual({ [s1]: "ACTIVE" });
  });

  it("carries a switch upwards and keeps one made by hand", async () => {
    const s1 = await server("s1");
    const child = await namespace("child", [s1]);
    const parent = await namespace("parent");
    const quiet = await namespace("quiet");
    const direct = await namespace("direct", [s1]);
    for (const p of [parent, quiet, direct]) await include(p, child);
    await setStatus(quiet, s1, "INACTIVE");

    await setStatus(child, s1, "INACTIVE");
    expect((await mounts(parent))[s1]).toBe("INACTIVE inherited");
    expect((await mounts(direct))[s1]).toBe("ACTIVE");
    await expect(setStatus(parent, s1, "ACTIVE")).rejects.toThrow(
      /off in the included namespace/,
    );

    await setStatus(child, s1, "ACTIVE");
    expect((await mounts(parent))[s1]).toBe("ACTIVE inherited");
    expect((await mounts(quiet))[s1]).toBe("INACTIVE inherited");
  });

  it("stays on while another included namespace has the server on", async () => {
    const s1 = await server("s1");
    const [a, b] = [await namespace("a", [s1]), await namespace("b", [s1])];
    const parent = await namespace("parent");
    await include(parent, a, b);
    await setStatus(a, s1, "INACTIVE");
    expect((await mounts(parent))[s1]).toBe("ACTIVE inherited");
    await setServers(b, "b", []);
    expect((await mounts(parent))[s1]).toBe("INACTIVE inherited");
  });

  it("starts tools as the included namespaces serve them", async () => {
    const s1 = await server("s1");
    const [open, closed] = [await tool(s1, "open"), await tool(s1, "closed")];
    const child = await namespace("child", [s1]);
    await repos.namespaceMappingsRepository.updateToolStatus({
      namespaceUuid: child,
      toolUuid: closed,
      serverUuid: s1,
      status: "INACTIVE",
    });
    await repos.namespaceMappingsRepository.updateToolOverrides({
      namespaceUuid: child,
      toolUuid: open,
      serverUuid: s1,
      overrideTitle: "Renamed",
    });
    const unlisted = await tool(s1, "unlisted");
    const parent = await namespace("parent");
    await include(parent, child);
    expect(await toolRow(parent, open)).toMatchObject({
      status: "ACTIVE",
      override_title: "Renamed",
    });
    expect((await toolRow(parent, closed))?.status).toBe("INACTIVE");
    expect((await toolRow(parent, unlisted))?.status).toBe("ACTIVE");

    // Under an allowlist child, a tool with no row is withheld.
    await repos.namespacesRepository.setToolPolicy(child, "allowlist");
    const strict = await namespace("strict");
    await include(strict, child);
    expect((await toolRow(strict, open))?.status).toBe("ACTIVE");
    expect((await toolRow(strict, unlisted))?.status).toBe("INACTIVE");

    await include(parent);
    expect(await toolRow(parent, open)).toBeUndefined();
  });

  const setTool = (
    namespaceUuid: string,
    serverUuid: string,
    toolUuid: string,
    status: "ACTIVE" | "INACTIVE",
  ) =>
    repos.namespaceMappingsRepository.updateToolStatusReportingPrevious({
      namespaceUuid,
      serverUuid,
      toolUuid,
      status,
    });

  it("carries tool changes upwards, except to a tool set by hand", async () => {
    const s1 = await server("s1");
    const [a, b] = [await tool(s1, "a"), await tool(s1, "b")];
    const child = await namespace("child", [s1]);
    const middle = await namespace("middle");
    await include(middle, child);
    const top = await namespace("top");
    await include(top, middle);
    const statusOf = async (uuid: string, t: string) =>
      (await toolRow(uuid, t))?.status;

    const off = await setTool(child, s1, a, "INACTIVE");
    expect(off?.affected.map((x) => x.namespaceUuid)).toEqual([middle, top]);
    expect(await statusOf(top, a)).toBe("INACTIVE");
    await setTool(child, s1, a, "ACTIVE");
    expect(await statusOf(top, a)).toBe("ACTIVE");

    // By hand in the middle: it keeps its own value, and the top follows it.
    await setTool(middle, s1, b, "INACTIVE");
    await setTool(child, s1, b, "INACTIVE");
    await setTool(child, s1, b, "ACTIVE");
    expect(await statusOf(middle, b)).toBe("INACTIVE");
    expect(await statusOf(top, b)).toBe("INACTIVE");

    // By hand towards "on", with the included namespace off.
    await setTool(top, s1, a, "ACTIVE");
    await setTool(child, s1, a, "INACTIVE");
    expect(await statusOf(middle, a)).toBe("INACTIVE");
    expect(await statusOf(top, a)).toBe("ACTIVE");
  });

  it("follows a policy change and a tool with no row", async () => {
    const s1 = await server("s1");
    const child = await namespace("child", [s1]);
    const parent = await namespace("parent");
    await include(parent, child);
    // Discovered after the include: no row in either namespace.
    const late = await tool(s1, "late");

    await repos.namespacesRepository.setToolPolicy(child, "allowlist");
    expect(await toolRow(parent, late)).toMatchObject({
      status: "INACTIVE",
      inherited: true,
    });
    await repos.namespacesRepository.setToolPolicy(child, "allow_all");
    expect((await toolRow(parent, late))?.status).toBe("ACTIVE");
  });

  it("never opens a tool in an including allowlist", async () => {
    const s1 = await server("s1");
    const a = await tool(s1, "a");
    const child = await namespace("child", [s1]);
    const parent = await namespace("parent");
    await repos.namespacesRepository.setToolPolicy(parent, "allowlist");
    await include(parent, child);
    await setTool(child, s1, a, "INACTIVE");
    await setTool(child, s1, a, "ACTIVE");
    expect((await toolRow(parent, a))?.status).toBe("INACTIVE");
    await setTool(parent, s1, a, "ACTIVE");
    await setTool(child, s1, a, "INACTIVE");
    expect((await toolRow(parent, a))?.status).toBe("ACTIVE");
  });

  it("leaves the tools of a direct mount alone", async () => {
    const s1 = await server("s1");
    const a = await tool(s1, "a");
    const child = await namespace("child", [s1]);
    const parent = await namespace("parent", [s1]);
    await include(parent, child);
    await setTool(child, s1, a, "INACTIVE");
    expect((await toolRow(parent, a))?.status).toBe("ACTIVE");
  });

  it("migration 0051 marks as inherited only what nobody set by hand", async () => {
    const s1 = await server("s1");
    const [same, differs, audited] = [
      await tool(s1, "same"),
      await tool(s1, "differs"),
      await tool(s1, "audited"),
    ];
    const child = await namespace("child", [s1]);
    const parent = await namespace("parent");
    await include(parent, child);
    await setTool(parent, s1, differs, "INACTIVE");
    await db
      .update(schema.namespaceToolMappingsTable)
      .set({ inherited: false });
    await db.insert(schema.auditLogTable).values({
      actor_type: "user",
      action: "namespace.tool_status",
      outcome: "success",
      target_type: "namespace",
      target_id: parent,
      detail: { tool_uuid: audited, status: "ACTIVE" },
    });

    const migration = readFileSync(
      new URL(
        "../../../drizzle/0051_namespace_tool_inherited.sql",
        import.meta.url,
      ),
      "utf8",
    );
    for (const statement of migration.split("--> statement-breakpoint")) {
      await db.execute(statement as never);
    }

    expect(await toolRow(parent, same)).toMatchObject({ inherited: true });
    expect(await toolRow(parent, differs)).toMatchObject({
      inherited: false,
      status: "INACTIVE",
    });
    expect(await toolRow(parent, audited)).toMatchObject({ inherited: false });
    expect(await toolRow(child, same)).toMatchObject({ inherited: false });
  });

  it("refuses loops, other owners and private namespaces in a public one", async () => {
    const [a, b, c] = [
      await namespace("a"),
      await namespace("b"),
      await namespace("c"),
    ];
    await include(a, b);
    await include(b, c);
    const loop = { rule: "namespace_include_loop" };
    await expect(include(c, a)).rejects.toMatchObject(loop);
    await expect(include(a, a)).rejects.toMatchObject(loop);

    const mine = await namespace("mine", [await server("p", OWNER_A)], OWNER_A);
    const theirs = await namespace("theirs", [], OWNER_B);
    await expect(include(a, mine)).rejects.toMatchObject({
      rule: "namespace_include_owner_mismatch",
    });
    for (const [parent, child] of [
      [mine, theirs],
      [theirs, a],
    ] as const) {
      await expect(include(parent, child)).rejects.toMatchObject({
        rule: "namespace_not_found",
      });
    }
    expect(await edges()).toHaveLength(2);
    await include(mine, a);
    expect(await edges()).toHaveLength(3);
  });

  it("refuses an owner change that would break an include", async () => {
    const child = await namespace("child");
    const parent = await namespace("parent");
    await include(parent, child);
    const chown = (uuid: string, name: string, user_id: string | null) =>
      repos.namespacesRepository.updateReportingPrevious(
        { uuid, name, user_id, callerUserId: OWNER_A },
        "person",
      );
    await expect(chown(child, "child", OWNER_A)).rejects.toMatchObject({
      rule: "namespace_include_owner_mismatch",
    });
    await chown(parent, "parent", OWNER_A);
    await chown(child, "child", OWNER_A);
    await expect(chown(parent, "parent", null)).rejects.toMatchObject({
      rule: "namespace_include_owner_mismatch",
    });
  });

  it("takes a deleted namespace's servers out of the ones that included it", async () => {
    const [s1, s2] = [await server("s1"), await server("s2")];
    const child = await namespace("child", [s1]);
    const parent = await namespace("parent", [s2]);
    const top = await namespace("top");
    await include(parent, child);
    await include(top, parent);
    const gone = await repos.namespacesRepository.deleteByUuid(child);
    expect(gone?.affected.map((a) => a.namespaceUuid)).toEqual([parent, top]);
    expect(await mounts(top)).toEqual({ [s2]: "ACTIVE inherited" });
    expect(await edges()).toHaveLength(1);
  });

  it("describes only what the caller may list", async () => {
    const s1 = await server("s1");
    const child = await namespace("child", [s1]);
    const mine = await namespace("mine", [], OWNER_A);
    await include(mine, child);
    const repo = repos.namespaceIncludesRepository;
    expect(await repo.describe(mine, OWNER_A)).toEqual({
      includes: [{ uuid: child, name: "child" }],
      includedBy: [],
      ancestors: [],
      inheritedServers: [
        { serverUuid: s1, from: ["child"], offInIncluded: false },
      ],
    });
    expect((await repo.describe(child, OWNER_A)).includedBy).toHaveLength(1);
    expect((await repo.describe(child, OWNER_B)).includedBy).toEqual([]);
  });

  it("serializes competing writes", async () => {
    const s1 = await server("s1");
    for (let round = 0; round < 5; round++) {
      const a = await namespace(`a${round}`);
      const b = await namespace(`b${round}`);
      const crossed = await Promise.allSettled([include(a, b), include(b, a)]);
      expect(crossed.map((r) => r.status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);

      const child = await namespace(`child${round}`);
      const parent = await namespace(`parent${round}`);
      await Promise.all([
        include(parent, child),
        setServers(child, `child${round}`, [s1]),
      ]);
      expect(await mounts(parent)).toEqual({ [s1]: "ACTIVE inherited" });
    }
  });
});
