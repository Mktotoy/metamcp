/**
 * OAuth sign-in on `/admin-mcp`, from discovery to a change, against a real
 * Postgres: the grant only an administrator gets, that it is good on this
 * surface and nowhere else, and what stops it.
 *
 * GATING: opt-in via TEST_DATABASE_URL, never DATABASE_URL.
 */
import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";

import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  createFixture,
  type Fixture,
} from "../trpc/admin-plane-integration-fixture";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const HOST = "relay.tailnet.test";
const RESOURCE = `https://${HOST}/admin-mcp`;
const CALLBACK = "http://localhost:53682/callback";

vi.mock("@/utils/logger", () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../lib/metamcp/mcp-server-pool", () => ({
  mcpServerPool: { getLastConnectFailures: () => ({}) },
}));
vi.mock("../lib/metamcp/metamcp-server-pool", () => ({
  metaMcpServerPool: {},
}));

describe.skipIf(!TEST_DATABASE_URL)("/admin-mcp OAuth (real Postgres)", () => {
  let fx: Fixture;
  let oauth: string;
  let oauthServer: import("node:http").Server;
  let clientId: string;

  const sql = async (query: string, params: unknown[] = []) =>
    (await fx.suiteLock.query(query, params)).rows;

  beforeAll(async () => {
    process.env.ADMIN_MCP_HOSTS = HOST;
    fx = await createFixture(TEST_DATABASE_URL as string, "adminoauth");
    const utils = await import("./oauth/utils");
    const app = express();
    app.use(utils.securityHeaders);
    app.use(utils.jsonParsingMiddleware);
    app.use(utils.urlencodedParsingMiddleware);
    for (const { default: router } of [
      await import("./oauth/metadata"),
      await import("./oauth/authorization"),
      await import("./oauth/token"),
    ]) {
      app.use(router);
    }
    await new Promise<void>((resolve) => {
      oauthServer = app.listen(0, "127.0.0.1", resolve);
    });
    oauth = `http://127.0.0.1:${(oauthServer.address() as AddressInfo).port}`;

    const { oauthRepository } = await import("../db/repositories");
    clientId = `mcp_client_${fx.run}`;
    await oauthRepository.upsertClient({
      client_id: clientId,
      client_name: "itest",
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      registration_source: "admin",
      approval_status: "approved",
    } as Parameters<typeof oauthRepository.upsertClient>[0]);
  });

  afterAll(async () => {
    delete process.env.ADMIN_MCP_HOSTS;
    await new Promise((resolve) => oauthServer?.close(resolve));
    if (clientId) {
      await sql(`DELETE FROM oauth_clients WHERE client_id = $1`, [clientId]);
    }
    await fx?.close();
  });

  const proxied = (host: string) => ({
    "x-forwarded-host": host,
    "x-forwarded-proto": "https",
  });
  const from = () => ({ "cf-connecting-ip": fx.uniqueIp() });

  async function authorize(cookie: string, resource?: string) {
    const verifier = randomBytes(32).toString("base64url");
    const query = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: CALLBACK,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      // Asking for the scope by name must change nothing.
      scope: "relay-admin",
      ...(resource ? { resource } : {}),
    });
    const res = await fetch(`${oauth}/oauth/authorize?${query}`, {
      redirect: "manual",
      headers: { cookie, ...from() },
    });
    return { res, verifier };
  }

  async function approve(cookie: string, authorized: Response) {
    const areq = new URL(
      authorized.headers.get("location") as string,
    ).searchParams.get("areq") as string;
    const nonce = authorized.headers.getSetCookie().map((c) => c.split(";")[0]);
    return fetch(`${oauth}/oauth/authorize/decision`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: [cookie, ...nonce].join("; "), ...from() },
      body: new URLSearchParams({ areq, decision: "approve" }),
    });
  }

  async function token(fields: Record<string, string>) {
    const res = await fetch(`${oauth}/oauth/token`, {
      method: "POST",
      headers: from(),
      body: new URLSearchParams({ client_id: clientId, ...fields }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as {
      access_token: string;
      refresh_token: string;
      scope: string;
    };
  }

  async function signIn(cookie: string, resource?: string) {
    const { res, verifier } = await authorize(cookie, resource);
    expect(res.status).toBe(302);
    const page = await (await approve(cookie, res)).text();
    return token({
      grant_type: "authorization_code",
      code: /<code>(mcp_code_[\w-]+)<\/code>/.exec(page)?.[1] as string,
      redirect_uri: CALLBACK,
      code_verifier: verifier,
    });
  }

  const call = (
    bearer: string,
    {
      host = HOST,
      ip = fx.uniqueIp(),
      cookie,
      method = "tools/list",
      params,
    }: {
      host?: string;
      ip?: string;
      cookie?: string;
      method?: string;
      params?: unknown;
    } = {},
  ) =>
    fetch(`${fx.base}/admin-mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "x-forwarded-host": host,
        "cf-connecting-ip": ip,
        authorization: `Bearer ${bearer}`,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });

  it("leads a client without a credential to the sign-in, on the named host only", async () => {
    const res = await fetch(`${fx.base}/admin-mcp`, {
      method: "POST",
      headers: { ...proxied(HOST), ...from() },
    });
    expect(res.status).toBe(401);
    const path = "/.well-known/oauth-protected-resource/admin-mcp";
    expect(res.headers.get("www-authenticate")).toBe(
      `Bearer realm="MetaMCP", scope="relay-admin", resource_metadata="https://${HOST}${path}"`,
    );
    const discover = (host: string) =>
      fetch(`${oauth}${path}`, { headers: proxied(host) });
    expect(await (await discover(HOST)).json()).toMatchObject({
      resource: RESOURCE,
      authorization_servers: ["http://127.0.0.1:1/"],
      scopes_supported: ["relay-admin"],
    });
    expect((await discover("relay.example.test")).status).toBe(404);
  });

  it("signs an administrator in, and a refreshed token keeps working", async () => {
    const first = await signIn(fx.ownerCookie, RESOURCE);
    expect(first.scope).toBe("relay-admin");
    expect((await call(first.access_token)).status).toBe(200);
    expect(
      (await call(first.access_token, { host: "relay.example.test" })).status,
    ).toBe(404);

    const second = await token({
      grant_type: "refresh_token",
      refresh_token: first.refresh_token,
    });
    expect(second.scope).toBe("relay-admin");
    expect((await call(second.access_token)).status).toBe(200);
  });

  it("refuses a member at sign-in, and an administrator demoted before approving", async () => {
    expect((await authorize(fx.memberCookie, RESOURCE)).res.status).toBe(403);

    const { res } = await authorize(fx.ownerCookie, RESOURCE);
    await fx.setRole(fx.ownerId, "member");
    try {
      expect((await approve(fx.ownerCookie, res)).status).toBe(403);
    } finally {
      await fx.setRole(fx.ownerId, "admin");
    }
  });

  it("gives an ordinary token for any other resource, refused here", async () => {
    for (const resource of [
      undefined,
      "https://relay.example.test/admin-mcp",
      `${RESOURCE}/x`,
      `https://${HOST}/metamcp/a/mcp`,
    ]) {
      const { access_token, scope } = await signIn(fx.ownerCookie, resource);
      expect(scope).toBe("mcp");
      const res = await call(access_token);
      expect(res.status).toBe(403);
      expect(res.headers.get("www-authenticate")).toContain(
        `error="insufficient_scope"`,
      );
    }
  });

  it("is refused on /trpc and on an endpoint an ordinary token opens", async () => {
    const admin = await signIn(fx.ownerCookie, RESOURCE);
    const ordinary = await signIn(fx.ownerCookie);
    const endpointUuid = await fx.endpoint({
      name: "oauth",
      oauth: true,
      apiKeyAuth: false,
    });
    const present = (bearer: string) =>
      fx.authenticateKey({
        endpointUuid,
        token: bearer,
        via: "bearer",
        ip: fx.uniqueIp(),
      });
    expect((await present(ordinary.access_token)).next).toBe(true);
    expect(await present(admin.access_token)).toMatchObject({
      next: false,
      status: 401,
    });
    const trpc = async (key: string) =>
      (
        await fx.trpc("frontend.namespaces.listWeights", undefined, "query", {
          key,
          ip: fx.uniqueIp(),
        })
      ).status;
    expect(await trpc(fx.operator.key)).toBe(200);
    expect(await trpc(admin.access_token)).toBe(401);
  });

  it("stops at once on demotion, a disabled account, a withdrawn client, expiry and revocation", async () => {
    const { access_token } = await signIn(fx.ownerCookie, RESOURCE);
    const during = async (change: string, undo: string, id: string) => {
      await sql(change, [id]);
      try {
        return (await call(access_token)).status;
      } finally {
        await sql(undo, [id]);
      }
    };
    const user = (set: string) => `UPDATE users SET ${set} WHERE id = $1`;
    expect(
      await during(user("role='member'"), user("role='admin'"), fx.ownerId),
    ).toBe(403);
    expect(
      await during(user("disabled=true"), user("disabled=false"), fx.ownerId),
    ).toBe(401);
    const client = (status: string) =>
      `UPDATE oauth_clients SET approval_status='${status}' WHERE client_id = $1`;
    expect(await during(client("pending"), client("approved"), clientId)).toBe(
      401,
    );
    const expiry = (value: string) =>
      `UPDATE oauth_access_tokens SET expires_at = now() ${value} WHERE client_id = $1`;
    expect(
      await during(
        expiry("- interval '1 s'"),
        expiry("+ interval '1 h'"),
        clientId,
      ),
    ).toBe(401);
    expect((await call(access_token)).status).toBe(200);
    await sql(`DELETE FROM oauth_access_tokens WHERE client_id = $1`, [
      clientId,
    ]);
    expect((await call(access_token)).status).toBe(401);
  });

  it("limits unknown tokens, with or without a cookie", async () => {
    const ip = fx.uniqueIp();
    const statuses = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const cookie = i % 2 ? fx.ownerCookie : undefined;
      statuses.add((await call("mcp_token_unknown", { ip, cookie })).status);
    }
    expect([...statuses]).toEqual([401, 429]);
    const { access_token } = await signIn(fx.ownerCookie, RESOURCE);
    const cookie = fx.ownerCookie;
    expect((await call(access_token, { ip, cookie })).status).toBe(429);
  });

  it("records a change under the grant, its owner and its client", async () => {
    const { access_token } = await signIn(fx.ownerCookie, RESOURCE);
    const namespaceUuid = await fx.namespace("oauth-audit");
    const [{ uuid: serverUuid }] = await sql(
      `INSERT INTO mcp_servers (name, type, url)
       VALUES ($1, 'STREAMABLE_HTTP', 'https://upstream.test') RETURNING uuid`,
      [`oauth-${fx.run}`],
    );
    try {
      await sql(
        `INSERT INTO namespace_server_mappings (namespace_uuid, mcp_server_uuid)
         VALUES ($1, $2)`,
        [namespaceUuid, serverUuid],
      );
      await sql(
        `INSERT INTO tools (name, tool_schema, mcp_server_uuid)
         VALUES ('a', '{"type":"object"}', $1)`,
        [serverUuid],
      );
      const res = await call(access_token, {
        method: "tools/call",
        params: {
          name: "set_tools_status",
          arguments: {
            namespace_uuid: namespaceUuid,
            every_tool: true,
            status: "INACTIVE",
            reason: "itest",
          },
        },
      });
      expect(await res.text()).toContain("changed");
      const [{ family_id }] = await sql(
        `SELECT family_id FROM oauth_access_tokens
          WHERE client_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [clientId],
      );
      expect(
        await fx.auditNow(
          `action = 'namespace.tool_status_bulk' AND target_id = $1`,
          [namespaceUuid],
        ),
      ).toMatchObject([
        {
          actor_id: family_id,
          detail: {
            reason: "itest",
            admin_plane: {
              key_uuid: family_id,
              owner_user_id: fx.ownerId,
              scope: "operator",
              oauth_client_id: clientId,
            },
          },
        },
      ]);
    } finally {
      await sql(`DELETE FROM mcp_servers WHERE uuid = $1`, [serverUuid]);
    }
  });
});
