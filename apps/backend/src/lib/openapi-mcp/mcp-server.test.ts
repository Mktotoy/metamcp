import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it, vi } from "vitest";

import { buildOpenApiMcpServer } from "./mcp-server";
import type { OpenApiServerConfig } from "./types";

const cfg: OpenApiServerConfig = {
  id: "t",
  baseUrl: "https://api.example.com",
  tools: [
    {
      name: "listItems",
      description: "GET /items",
      method: "GET",
      path: "/items",
      params: [],
      hasBody: false,
      inputSchema: { type: "object", properties: {} },
    },
  ],
};

describe("buildOpenApiMcpServer", () => {
  it("lists the compiled tools and calls the upstream API", async () => {
    const fetchImpl = vi.fn(async () => new Response("[1,2]", { status: 200 }));
    const server = buildOpenApiMcpServer(cfg, fetchImpl, "demo");
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "1" });
    await Promise.all([server.connect(a), client.connect(b)]);

    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["listItems"]);

    const result = await client.callTool({ name: "listItems", arguments: {} });
    expect(result.isError).toBe(false);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example.com/items",
      expect.objectContaining({ method: "GET" }),
    );

    const unknown = await client.callTool({ name: "nope", arguments: {} });
    expect(unknown.isError).toBe(true);
    await client.close();
  });
});
