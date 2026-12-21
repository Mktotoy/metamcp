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
    expect((init.headers as Record<string, string>)["X-Api-Key"]).toBe(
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
});
