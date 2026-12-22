import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearRegistryCacheForTests,
  fetchRegistryPage,
} from "./registry-client";

const urls: URL[] = [];
const stub = () =>
  vi.stubGlobal("fetch", async (url: URL) => {
    urls.push(url);
    return Response.json({ servers: [], metadata: { nextCursor: "n" } });
  });

afterEach(() => {
  vi.unstubAllGlobals();
  clearRegistryCacheForTests();
  urls.length = 0;
});

describe("fetchRegistryPage", () => {
  it("asks only for the latest version of each server", async () => {
    stub();
    const page = await fetchRegistryPage({ search: "github", limit: 50 });
    expect(urls[0]?.searchParams.get("version")).toBe("latest");
    expect(urls[0]?.searchParams.get("search")).toBe("github");
    expect(page.nextCursor).toBe("n");
  });

  it("does not send a search the registry would refuse as too short", async () => {
    stub();
    await fetchRegistryPage({ search: "ai ", limit: 50 });
    await fetchRegistryPage({ limit: 50 });
    expect(urls).toHaveLength(1);
    expect(urls[0]?.searchParams.has("search")).toBe(false);
  });
});
