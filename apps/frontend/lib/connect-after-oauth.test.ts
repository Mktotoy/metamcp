import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  markConnectAfterOAuth,
  takeConnectAfterOAuth,
} from "./connect-after-oauth";

const UUID = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-8888-4777-8666-555555555555";

describe("connect-after-oauth marker", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("window", {});
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, String(value)),
      removeItem: (key: string) => store.delete(key),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is false when no OAuth flow was started (plain page visit)", () => {
    expect(takeConnectAfterOAuth(UUID)).toBe(false);
  });

  it("is true once for the server whose flow was started", () => {
    markConnectAfterOAuth(UUID);
    expect(takeConnectAfterOAuth(UUID)).toBe(true);
    expect(takeConnectAfterOAuth(UUID)).toBe(false);
  });

  it("does not resume a different server, and keeps the marker for the right one", () => {
    markConnectAfterOAuth(UUID);
    expect(takeConnectAfterOAuth(OTHER)).toBe(false);
    expect(takeConnectAfterOAuth(UUID)).toBe(true);
  });
});
