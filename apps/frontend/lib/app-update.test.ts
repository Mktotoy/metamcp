/**
 * An open page learns about a new deployment by comparing build ids. The notice
 * must appear for a different build and for nothing else: a gateway that is
 * restarting or out of reach is not a new version.
 */
import { describe, expect, it, vi } from "vitest";

import { findNewBuild } from "./app-update";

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
