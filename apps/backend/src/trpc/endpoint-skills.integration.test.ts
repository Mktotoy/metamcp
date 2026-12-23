/**
 * Skills of an endpoint, end to end against a real Postgres: migration 0052,
 * who may turn them on, what `/metamcp/<name>/skills` then answers, and that
 * `/metamcp/<name>/mcp` answers byte for byte as before.
 *
 * GATING: opt-in via TEST_DATABASE_URL, never DATABASE_URL.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  modernRequest,
  tempSkillsRoot,
  writeSkill,
} from "../lib/skills/skills-test-support";
import { createFixture, type Fixture } from "./admin-plane-integration-fixture";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/utils/logger", () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../lib/metamcp/mcp-server-pool", () => ({
  mcpServerPool: { getLastConnectFailures: () => ({}) },
}));
vi.mock("../lib/metamcp/metamcp-server-pool", () => ({
  metaMcpServerPool: {},
}));

describe.skipIf(!TEST_DATABASE_URL)("endpoint skills (real Postgres)", () => {
  let fx: Fixture;
  let server: Server;
  let root: string;
  let base: string;
  let name: string;
  let endpointUuid: string;
  let key: string;

  const send = (transport: string, init: RequestInit, apiKey = key) =>
    fetch(`${base}/metamcp/${name}/${transport}`, {
      ...init,
      headers: { ...init.headers, ...(apiKey ? { "x-api-key": apiKey } : {}) },
    });
  const skills = async (method: string, params = {}) => {
    const response = await send("skills", modernRequest(method, params));
    // Asserted field by field below.

    return { status: response.status, body: (await response.json()) as any };
  };
  const set = (enabled: boolean, directory: string | null, options = {}) =>
    fx.trpc(
      "frontend.endpointSkills.set",
      { endpoint_uuid: endpointUuid, enabled, directory },
      "mutation",
      { cookie: fx.ownerCookie, ...options },
    );

  beforeAll(async () => {
    root = await tempSkillsRoot();
    await writeSkill(path.join(root, "team"), "alpha");
    process.env.MCP_SKILLS_ROOT = root;
    fx = await createFixture(TEST_DATABASE_URL as string, "skills");
    endpointUuid = await fx.endpoint({ name: "skills" });
    const stored = await fx.suiteLock.query(
      `SELECT name FROM endpoints WHERE uuid = $1`,
      [endpointUuid],
    );
    name = stored.rows[0].name;
    key = (await fx.dataKey({ name: "skills", ownerId: null })).key;
    const { default: router } = await import("../routers/public-metamcp");
    const app = express().use("/metamcp", router);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    delete process.env.MCP_SKILLS_ROOT;
    server?.closeAllConnections();
    server?.close();
    await fx?.close();
    if (root) await rm(root, { recursive: true, force: true });
  });

  it("migration 0052 can run twice and refuses a served endpoint without a folder", async () => {
    const statements = readFileSync(
      path.resolve(__dirname, "../../drizzle/0052_endpoint_skills.sql"),
      "utf8",
    );
    await fx.suiteLock.query(statements);
    await expect(
      fx.suiteLock.query(
        `INSERT INTO endpoint_skills (endpoint_uuid, enabled) VALUES ($1, true)`,
        [endpointUuid],
      ),
    ).rejects.toThrow("endpoint_skills_directory_check");
  });

  it("is off by default, and says so only to an authenticated caller", async () => {
    expect((await skills("server/discover")).status).toBe(404);
    const anonymous = await send(
      "skills",
      modernRequest("server/discover"),
      "",
    );
    expect(anonymous.status).toBe(401);
  });

  it("only a human administrator can turn it on", async () => {
    const attempts = [
      { cookie: fx.memberCookie },
      { cookie: undefined, key: fx.operator.key },
      { cookie: undefined, key: fx.sync.key },
    ];
    for (const options of attempts) {
      expect((await set(true, "team", options)).status).toBe(403);
    }
    expect((await skills("server/discover")).status).toBe(404);
  });

  it("refuses to save a folder it cannot serve", async () => {
    expect((await set(true, "missing")).data).toMatchObject({
      success: false,
      message: "The folder was not found.",
    });
    expect((await set(true, "../etc")).status).toBe(400);
    expect((await set(true, null)).status).toBe(400);
  });

  it("serves the folder once on, and leaves /mcp as it was", async () => {
    const probe = modernRequest("server/discover");
    const mcp = async () => {
      const response = await send("mcp", probe);
      const headers = Object.fromEntries(response.headers);
      delete headers.date;
      return { status: response.status, headers, body: await response.text() };
    };
    const before = await mcp();
    expect(before.status).toBe(400);
    expect(before.body).toContain("-32601");

    expect((await set(true, "team")).data).toMatchObject({
      success: true,
      data: { enabled: true, directory: "team", skills: ["alpha"] },
    });
    expect(await mcp()).toEqual(before);

    const discover = await skills("server/discover");
    expect(discover.status).toBe(200);
    expect(discover.body.result.supportedVersions).toContain("2026-07-28");
    expect(discover.body.result.capabilities.extensions).toHaveProperty([
      "io.modelcontextprotocol/skills",
    ]);

    const uri = `skill://${name}/alpha/SKILL.md`;
    const list = await skills("skills/list");
    expect(list.body.result.skills).toHaveLength(1);
    expect(list.body.result.skills[0]).toMatchObject({
      uri,
      frontmatter: { name: "alpha", description: "The alpha skill" },
    });
    const read = await skills("resources/read", { uri });
    const { text } = read.body.result.contents[0];
    expect(text).toBe(
      readFileSync(path.join(root, "team/alpha/SKILL.md"), "utf8"),
    );
    const digest = createHash("sha256").update(text).digest("hex");
    expect(JSON.stringify(list.body.result.skills[0])).toContain(digest);
  });

  it("serves nothing outside the folder", async () => {
    for (const uri of [
      `skill://${name}/../../etc/passwd`,
      `skill://${name}/alpha/../../secret`,
      "file:///etc/passwd",
    ]) {
      const answer = await skills("resources/read", { uri });
      expect(answer.body.error).toBeDefined();
      expect(answer.body.result).toBeUndefined();
    }
  });

  it("stops at once when turned off, keeps the folder, and is audited", async () => {
    expect((await set(false, "team")).data).toMatchObject({
      data: { enabled: false, directory: "team", skills: [] },
    });
    expect((await skills("skills/list")).status).toBe(404);
    const rows = await fx.auditEventually(
      `action = 'endpoint.skills.set' AND target_id = $1`,
      [endpointUuid],
    );
    expect(rows.map((row) => row.detail)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ enabled: true, directory: "team" }),
        expect.objectContaining({ enabled: false, directory: "team" }),
      ]),
    );
  });
});
