/* eslint-disable @typescript-eslint/no-non-null-assertion -- rows the test just wrote */
/**
 * The tool inventory (migration 0050) and the namespace weights read from it,
 * against a real Postgres. Skipped without TEST_DATABASE_URL; run by the
 * `test:integration` script, on a migrated database.
 */
import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)("tool inventory (real Postgres)", () => {
  let db: typeof import("../index").db;
  let tools: typeof import("./tools.repo").toolsRepository;
  let weights: typeof import("./namespace-weights.repo").namespaceWeightsRepository;
  let weighNamespaces: typeof import("../../lib/namespace-weights").weighNamespaces;
  let namespaceUuid: string;
  let serverUuid: string;
  let serverName: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    ({ db } = await import("../index"));
    ({ toolsRepository: tools } = await import("./tools.repo"));
    ({ namespaceWeightsRepository: weights } = await import(
      "./namespace-weights.repo"
    ));
    ({ weighNamespaces } = await import("../../lib/namespace-weights"));
  });

  const one = async (query: ReturnType<typeof sql>) =>
    (await db.execute<{ uuid: string }>(query)).rows[0]!.uuid;

  beforeEach(async () => {
    const tag = randomUUID().slice(0, 8);
    namespaceUuid = await one(
      sql`INSERT INTO namespaces (name) VALUES (${`inv-${tag}`}) RETURNING uuid`,
    );
    serverName = `srv-${tag}`;
    serverUuid = await one(
      sql`INSERT INTO mcp_servers (name) VALUES (${serverName}) RETURNING uuid`,
    );
    await db.execute(sql`
      INSERT INTO namespace_server_mappings (namespace_uuid, mcp_server_uuid)
      VALUES (${namespaceUuid}, ${serverUuid})`);
  });

  const listing = (...names: string[]) =>
    tools.syncTools({
      mcpServerUuid: serverUuid,
      tools: names.map((name) => ({
        name,
        description: "d",
        inputSchema: {},
        annotations: { readOnlyHint: true },
      })),
    });
  const stored = async () =>
    Object.fromEntries(
      (await tools.findByMcpServerUuid(serverUuid)).map((t) => [t.name, t]),
    );
  const weigh = async () =>
    (await weights.listAccessibleToUser("nobody")).find(
      (w) => w.namespaceUuid === namespaceUuid,
    )!;
  const mapping = (toolUuid: string, status: string) =>
    db.execute(sql`
      INSERT INTO namespace_tool_mappings
        (namespace_uuid, tool_uuid, mcp_server_uuid, status)
      VALUES (${namespaceUuid}, ${toolUuid}, ${serverUuid}, ${status})`);

  it("stores the server's annotations, and drops them when it drops them", async () => {
    await listing("a");
    expect((await stored()).a!.annotations).toEqual({ readOnlyHint: true });
    await tools.syncTools({
      mcpServerUuid: serverUuid,
      tools: [{ name: "a", inputSchema: {} }],
    });
    expect((await stored()).a!.annotations).toBeNull();
  });

  it("keeps annotations and last_seen_at when a namespace refresh writes the tool", async () => {
    await listing("a");
    await tools.bulkUpsert({
      mcpServerUuid: serverUuid,
      tools: [{ name: "a", description: "new", inputSchema: {} }],
    });
    const { a } = await stored();
    expect(a!.description).toBe("new");
    expect(a!.annotations).toEqual({ readOnlyHint: true });
    const seen = await db.execute<{ seen: boolean }>(sql`
      SELECT last_seen_at IS NOT NULL AS seen FROM tools WHERE uuid = ${a!.uuid}`);
    expect(seen.rows[0]!.seen).toBe(true);
  });

  it("weighs only the tools the namespace serves", async () => {
    await listing("a", "b");
    const both = await weigh();
    expect(both).toMatchObject({ tools: 2, servedTools: 2 });

    await mapping((await stored()).b!.uuid, "INACTIVE");
    const less = await weigh();
    expect(less).toMatchObject({ tools: 2, servedTools: 1 });
    expect(less.servedChars).toBe(both.servedChars / 2);
    expect(less.servers).toHaveLength(1);

    await db.execute(sql`
      UPDATE namespaces SET tool_policy = 'allowlist' WHERE uuid = ${namespaceUuid}`);
    expect(await weigh()).toMatchObject({ servedTools: 0, servedChars: 0 });
  });

  it("serves nothing through a switched-off mount", async () => {
    await listing("a");
    await db.execute(sql`
      UPDATE namespace_server_mappings SET status = 'INACTIVE'
      WHERE namespace_uuid = ${namespaceUuid}`);
    expect(await weigh()).toMatchObject({ tools: 1, servedTools: 0 });
  });

  it("leaves out a mapped tool its server no longer lists", async () => {
    await listing("a", "gone");
    await mapping((await stored()).gone!.uuid, "ACTIVE");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await listing("a");
    expect(Object.keys(await stored())).toEqual(["a", "gone"]);
    expect(await weigh()).toMatchObject({ tools: 1, servedTools: 1 });
  });

  it("does not weigh another user's private namespace", async () => {
    const owner = `u-${randomUUID()}`;
    await db.execute(sql`
      INSERT INTO users (id, name, email) VALUES (${owner}, 'x', ${`${owner}@example.com`})`);
    await db.execute(sql`
      UPDATE namespaces SET user_id = ${owner} WHERE uuid = ${namespaceUuid}`);
    expect(await weigh()).toBeUndefined();
    expect(
      (await weights.listAccessibleToUser(owner)).map((w) => w.namespaceUuid),
    ).toContain(namespaceUuid);
  });

  const endpoint = (name: string) =>
    one(sql`
      INSERT INTO endpoints (name, namespace_uuid)
      VALUES (${`${name}-${serverName}`}, ${namespaceUuid}) RETURNING uuid`);
  const lean = (uuid: string, pins: string[], count: number) =>
    db.execute(sql`
      INSERT INTO endpoint_presentation
        (endpoint_uuid, tool_listing, pinned_tools, favorite_count)
      VALUES (${uuid}, 'lean',
        ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(pins)}::jsonb)),
        ${count})`);
  const listed = async () =>
    (await weighNamespaces("nobody")).find(
      (w) => w.namespaceUuid === namespaceUuid,
    )!;

  it("weighs a full endpoint as the whole namespace", async () => {
    await listing("a", "b");
    await endpoint("full");
    const w = await listed();
    expect(w.endpoints).toMatchObject([
      { lean: false, listedTools: 2, listedChars: w.servedChars },
    ]);
  });

  it("weighs a lean endpoint as its search tools and served favorites", async () => {
    await listing("a", "b", "off");
    await mapping((await stored()).off!.uuid, "INACTIVE");
    const uuid = await endpoint("lean");
    await lean(uuid, [], 0);
    const [bare] = (await listed()).endpoints;
    expect(bare).toMatchObject({ lean: true, listedTools: 4 });
    expect(bare!.listedChars).toBeGreaterThan(0);

    await db.execute(
      sql`DELETE FROM endpoint_presentation WHERE endpoint_uuid = ${uuid}`,
    );
    const names = ["a", "off", "missing"].map((n) => `${serverName}__${n}`);
    await lean(uuid, names, 0);
    const pinned = await listed();
    expect(pinned.endpoints[0]).toMatchObject({
      listedTools: 5,
      listedChars: bare!.listedChars + pinned.servedChars / 2,
    });
  });
});
