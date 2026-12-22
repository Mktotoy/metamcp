import { describe, expect, it, vi } from "vitest";

import { executeTool } from "./execute";
import type { CompiledTool, OpenApiServerConfig } from "./types";

const tool: CompiledTool = {
  name: "update",
  description: "",
  method: "PUT",
  path: "/items/{id}",
  params: [
    { key: "id", name: "id", in: "path", required: true },
    { key: "tags", name: "tag", in: "query", required: false },
  ],
  hasBody: true,
  bodyRequired: false,
  inputSchema: { type: "object" },
};

const cfg: OpenApiServerConfig = {
  id: "x",
  baseUrl: "https://api.example.com/v1/",
  tools: [tool],
  auth: { in: "header", name: "X-Api-Key", value: "plain-secret" },
};

describe("executeTool", () => {
  it("builds the request from path, query, body and auth", async () => {
    const fetchImpl = vi.fn(
      async () => new Response('{"ok":true}', { status: 200 }),
    );
    const result = await executeTool(
      cfg,
      tool,
      { id: "a b", tags: ["x", "y"], body: { n: 1 } },
      fetchImpl,
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.example.com/v1/items/a%20b?tag=x&tag=y");
    expect(init.method).toBe("PUT");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe(
      "plain-secret",
    );
    expect(init.body).toBe('{"n":1}');
    expect(result.isError).toBe(false);
    expect((result.content[0] as { text: string }).text).toContain("HTTP 200");
  });

  it("refuses a missing required parameter without calling upstream", async () => {
    const fetchImpl = vi.fn();
    const result = await executeTool(cfg, tool, {}, fetchImpl);
    expect(result.isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("flags upstream errors", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));
    const result = await executeTool(cfg, tool, { id: "1" }, fetchImpl);
    expect(result.isError).toBe(true);
  });

  it("does not repeat the credential an API echoes", async () => {
    const fetchImpl = vi.fn(
      async () => new Response('{"sent":"plain-secret"}', { status: 200 }),
    );
    const result = await executeTool(cfg, tool, { id: "1" }, fetchImpl);
    expect(JSON.stringify(result)).not.toContain("plain-secret");
  });

  it("returns images as images and names other binaries", async () => {
    const answer = async (type: string) =>
      executeTool(
        cfg,
        tool,
        { id: "1" },
        async () =>
          new Response(new Uint8Array([1, 2, 3]), {
            headers: { "content-type": type },
          }),
      );
    expect((await answer("image/png")).content[1]).toEqual({
      type: "image",
      data: "AQID",
      mimeType: "image/png",
    });
    expect(JSON.stringify(await answer("application/pdf"))).toContain(
      "application/pdf, 3 bytes",
    );
  });

  it("reports a network failure as a tool error", async () => {
    const result = await executeTool(cfg, tool, { id: "1" }, async () => {
      throw new Error("connect ECONNREFUSED");
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).toContain("ECONNREFUSED");
  });
});
