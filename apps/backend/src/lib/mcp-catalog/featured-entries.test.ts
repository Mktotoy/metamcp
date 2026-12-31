import { CatalogFeaturedResponseSchema } from "@repo/zod-types";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FEATURED_SERVICES } from "./featured";
import { clearFeaturedForTests, featuredServices } from "./featured-entries";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  clearFeaturedForTests();
});

const notion = async () => {
  const { services } = await featuredServices();
  const found = services.find(({ id }) => id === "notion");
  if (!found) throw new Error("notion is not listed");
  return found;
};

const publish = (url: string) =>
  vi.stubGlobal("fetch", async (address: URL) =>
    address.pathname.includes("com.notion%2Fmcp")
      ? Response.json({
          server: {
            name: "com.notion/mcp",
            description: "Published",
            version: "2.0.0",
            remotes: [{ type: "streamable-http", url }],
          },
          _meta: {
            "io.modelcontextprotocol.registry/official": {
              status: "active",
              updatedAt: "2026-12-01T00:00:00Z",
            },
          },
        })
      : new Response(null, { status: 404 }),
  );

describe("featured services", () => {
  it("has unique ids and https addresses", () => {
    const ids = FEATURED_SERVICES.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { url, websiteUrl } of FEATURED_SERVICES) {
      expect([url, websiteUrl].every((u) => u.startsWith("https://"))).toBe(
        true,
      );
    }
  });

  it("takes what the vendor publishes, and reads it again after an hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    publish("https://one.example/mcp");
    expect((await notion()).entry).toMatchObject({
      name: "notion",
      version: "2.0.0",
      updatedAt: "2026-12-01T00:00:00Z",
      remote: { url: "https://one.example/mcp" },
    });

    publish("https://two.example/mcp");
    expect((await notion()).entry.remote?.url).toBe("https://one.example/mcp");
    vi.advanceTimersByTime(61 * 60 * 1000);
    await notion();
    await vi.waitFor(async () =>
      expect((await notion()).entry.remote?.url).toBe(
        "https://two.example/mcp",
      ),
    );
  });

  it("still lists everything when the registry is down", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("down");
    });
    const { services, refreshedAt } = await featuredServices();
    expect(services).toHaveLength(FEATURED_SERVICES.length);
    expect(refreshedAt).toBeNull();
    expect(
      CatalogFeaturedResponseSchema.safeParse({
        services,
        refreshedAt,
        stdioAllowed: false,
      }).success,
    ).toBe(true);
  });
});
