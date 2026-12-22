import { beforeEach, describe, expect, it, vi } from "vitest";

const { findByUuid, update } = vi.hoisted(() => ({
  findByUuid: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/db/repositories", () => ({ mcpServersRepository: { findByUuid } }));
vi.mock("./mcp-servers.impl", () => ({
  mcpServersImplementations: { update, create: vi.fn() },
}));

import { openSecret, toUpstreamAuth } from "@/lib/openapi-mcp/auth";
import { configFromEnv, configToEnv } from "@/lib/openapi-mcp/config";
import { compileTools } from "@/lib/openapi-mcp/operations";

import { openApiMcpImplementations as impl } from "./openapi-mcp.impl";

const UUID = "6f7c2f5e-3f0f-4a53-9f57-0d3f5a6b7c8d";
const doc = (...ids: string[]) => ({
  openapi: "3.0.0",
  paths: Object.fromEntries(
    ids.map((id) => [`/${id}`, { get: { operationId: id } }]),
  ),
});
const actor = {} as never;
const savedConfig = () => configFromEnv(update.mock.calls[0][0].env);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("M365_TOKEN_KEK", Buffer.alloc(32, 7).toString("base64"));
  update.mockResolvedValue({ success: true });
  findByUuid.mockResolvedValue({
    uuid: UUID,
    name: "demo",
    user_id: "owner",
    url: "http://127.0.0.2:12009/openapi-mcp/x/mcp",
    env: configToEnv({
      id: "fixed-id",
      baseUrl: "https://api.example.com/v1",
      specUrl: "https://api.example.com/openapi.json",
      tools: compileTools(doc("a", "b")),
      auth: toUpstreamAuth({ kind: "bearer", value: "s3cret-token" }),
    }),
  });
});

const base = { uuid: UUID, baseUrl: "https://api.example.com/v2" };

describe("OpenAPI server editing", () => {
  it("returns the configuration without the credential", async () => {
    const res = await impl.getOpenApi({ uuid: UUID }, "owner");
    expect(res).toMatchObject({
      success: true,
      auth: { kind: "bearer", name: "Authorization" },
    });
    expect(JSON.stringify(res)).not.toMatch(/s3cret|enc:v1/);
  });

  it("hides another owner's private server", async () => {
    expect(await impl.getOpenApi({ uuid: UUID }, "other")).toEqual({
      success: false,
      message: "OpenAPI server not found",
    });
    await impl.updateFromOpenApi(
      { ...base, operations: ["a"] },
      "other",
      actor,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("narrows the operations, keeps the id and credential, renews the bearer", async () => {
    await impl.updateFromOpenApi(
      { ...base, operations: ["b"] },
      "owner",
      actor,
    );
    const cfg = savedConfig();
    expect(cfg).toMatchObject({ id: "fixed-id", baseUrl: base.baseUrl });
    expect(cfg?.specUrl).toBe("https://api.example.com/openapi.json");
    expect(cfg?.tools.map((t) => t.name)).toEqual(["b"]);
    expect(openSecret(cfg?.auth?.value ?? "")).toBe("Bearer s3cret-token");
    expect(update.mock.calls[0][0].bearerToken).toHaveLength(43);
  });

  it("adds operations from a new document and can remove the credential", async () => {
    await impl.updateFromOpenApi(
      {
        ...base,
        specText: JSON.stringify(doc("a", "c")),
        operations: ["a", "c"],
        auth: null,
      },
      "owner",
      actor,
    );
    const cfg = savedConfig();
    expect(cfg?.tools.map((t) => t.name)).toEqual(["a", "c"]);
    expect(cfg?.auth).toBeUndefined();
    expect(cfg?.specUrl).toBeUndefined();
  });

  it("refuses an operation the document no longer has", async () => {
    const res = await impl.updateFromOpenApi(
      { ...base, operations: ["a", "gone"] },
      "owner",
      actor,
    );
    expect(res.message).toMatch(/no longer in the document/);
    expect(update).not.toHaveBeenCalled();
  });

  it("does not carry the credential to another host", async () => {
    const moved = {
      uuid: UUID,
      baseUrl: "https://evil.test",
      operations: ["a"],
    };
    const res = await impl.updateFromOpenApi(moved, "owner", actor);
    expect(res.message).toMatch(/another host/);
    expect(update).not.toHaveBeenCalled();
    await impl.updateFromOpenApi(
      { ...moved, auth: { kind: "bearer", value: "new" } },
      "owner",
      actor,
    );
    expect(update).toHaveBeenCalledOnce();
  });
});
