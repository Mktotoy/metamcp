import { beforeEach, describe, expect, it, vi } from "vitest";

const getToken = vi.fn();
vi.mock("./token-refresh", () => ({
  getUpstreamAccessToken: (...args: unknown[]) => getToken(...args),
}));

import { refusedCredentials } from "../metamcp/refused-credentials";
import { withUpstreamOAuth } from "./oauth-fetch";

const auth = (init?: RequestInit) =>
  new Headers(init?.headers).get("authorization");

describe("withUpstreamOAuth", () => {
  beforeEach(() => {
    getToken.mockReset();
    refusedCredentials.clear("s1");
  });

  it("sets the current token over a stale static header", async () => {
    getToken.mockResolvedValue("fresh");
    const inner = vi.fn().mockResolvedValue(new Response("ok"));
    await withUpstreamOAuth("s1", inner)("https://x/mcp", {
      headers: { Authorization: "Bearer stale" },
    });
    expect(auth(inner.mock.calls[0][1])).toBe("Bearer fresh");
  });

  it("refreshes once and retries after a 401", async () => {
    getToken.mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    const inner = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(new Response("ok"));
    const res = await withUpstreamOAuth("s1", inner)("https://x/mcp", {
      method: "POST",
      body: "{}",
    });
    expect(res.status).toBe(200);
    expect(getToken).toHaveBeenLastCalledWith("s1", { force: true });
    expect(auth(inner.mock.calls[1][1])).toBe("Bearer new");
    expect(refusedCredentials.has("s1")).toBe(false);
  });

  it("returns the 401 and flags the server when the refresh gives nothing new", async () => {
    getToken.mockResolvedValue("same");
    const inner = vi.fn().mockResolvedValue(new Response("", { status: 401 }));
    const res = await withUpstreamOAuth("s1", inner)("https://x/mcp");
    expect(res.status).toBe(401);
    expect(inner).toHaveBeenCalledTimes(1);
    expect(refusedCredentials.has("s1")).toBe(true);
  });
});
