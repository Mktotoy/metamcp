/**
 * An open page learns about a new deployment by comparing build ids. The notice
 * must appear for a different build and for nothing else: a gateway that is
 * restarting or out of reach is not a new version.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { findNewBuild } from "./app-update";
import { readBuildId } from "./build-id";

const answering = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("findNewBuild", () => {
  it("returns the server's build when it differs from the page's", async () => {
    const fetchImpl = answering({ buildId: "new" });
    expect(await findNewBuild("old", fetchImpl)).toBe("new");
    expect(fetchImpl).toHaveBeenCalledWith(
      "/pwa/version",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("returns null when the build is the same", async () => {
    expect(
      await findNewBuild("same", answering({ buildId: "same" })),
    ).toBeNull();
  });

  it.each([
    ["an error status", answering({ buildId: "new" }, 502)],
    ["no build id", answering({ buildId: null })],
    ["an empty build id", answering({ buildId: "" })],
    ["a page instead of JSON", vi.fn(async () => new Response("<html>"))],
    [
      "a network failure",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    ],
  ])("returns null on %s", async (_name, fetchImpl) => {
    expect(await findNewBuild("old", fetchImpl)).toBeNull();
  });
});

describe("readBuildId", () => {
  afterEach(() => vi.unstubAllEnvs());

  const appWithBuild = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "build-id-"));
    mkdirSync(path.join(dir, ".next"));
    writeFileSync(path.join(dir, ".next", "BUILD_ID"), "abc123\n");
    return dir;
  };

  it("reads the id next build wrote", () => {
    expect(readBuildId(appWithBuild())).toBe("abc123");
  });

  it("is null without a build, and always null in development", () => {
    expect(
      readBuildId(mkdtempSync(path.join(tmpdir(), "no-build-"))),
    ).toBeNull();
    vi.stubEnv("NODE_ENV", "development");
    expect(readBuildId(appWithBuild())).toBeNull();
  });
});
