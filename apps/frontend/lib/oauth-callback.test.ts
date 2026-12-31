/** Where the callback of a sign-in the backend started leads. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const complete = vi.hoisted(() => vi.fn());
vi.mock("./trpc", () => ({
  vanillaTrpcClient: {
    frontend: { oauth: { completeAuthorization: { mutate: complete } } },
  },
}));
vi.mock("./oauth-provider", () => ({ createAuthProvider: vi.fn() }));

import { SESSION_KEYS } from "./constants";
import { completeOAuthCallback } from "./oauth-callback";

const store = new Map<string, string>();
vi.stubGlobal("sessionStorage", {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
  removeItem: (key: string) => store.delete(key),
});

describe("a sign-in the backend started", () => {
  beforeEach(() => {
    store.clear();
    complete.mockResolvedValue({ success: true, mcp_server_uuid: "s1" });
  });

  it("ends on the server's page", async () => {
    expect(await completeOAuthCallback("?code=c&state=s")).toBe(
      "/mcp-servers/s1",
    );
  });

  it("ends on the reconnect page it left from, once", async () => {
    store.set(SESSION_KEYS.RECONNECT_PAGE, "s1");
    expect(await completeOAuthCallback("?code=c&state=s")).toBe(
      "/reconnect/s1?done=1",
    );
    expect(store.size).toBe(0);
  });

  it("does not call another server's sign-in done", async () => {
    store.set(SESSION_KEYS.RECONNECT_PAGE, "s2");
    expect(await completeOAuthCallback("?code=c&state=s")).toBe(
      "/mcp-servers/s1",
    );
  });

  it("says on the reconnect page that it failed", async () => {
    store.set(SESSION_KEYS.RECONNECT_PAGE, "s1");
    complete.mockResolvedValue({ success: false, error: "refused" });
    expect(await completeOAuthCallback("?error=denied&state=s")).toBe(
      "/reconnect/s1?failed=1",
    );
  });
});
