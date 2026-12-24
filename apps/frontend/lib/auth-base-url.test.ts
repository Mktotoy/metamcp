/**
 * Sign-in calls stay on the origin that served the page, even when
 * NEXT_PUBLIC_APP_URL names another hostname (private admin UI, public OAuth).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ADMIN_URL = "https://admin.example.com";
const PUBLIC_URL = "https://public.example.com";

vi.mock("next-runtime-env", () => ({ env: () => ADMIN_URL }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", ADMIN_URL);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("getAuthBaseUrl", () => {
  it("uses the page's own origin in the browser", async () => {
    vi.stubGlobal("window", { location: { origin: PUBLIC_URL } });
    const { getAppUrl, getAuthBaseUrl } = await import("./env");
    expect(getAuthBaseUrl()).toBe(PUBLIC_URL);
    expect(getAppUrl()).toBe(ADMIN_URL);
  });

  it("falls back to the configured URL on the server", async () => {
    const { getAuthBaseUrl } = await import("./env");
    expect(getAuthBaseUrl()).toBe(ADMIN_URL);
  });
});

describe("authClient", () => {
  it("posts a sign-in to the page's origin, not to NEXT_PUBLIC_APP_URL", async () => {
    vi.stubGlobal("window", { location: { origin: PUBLIC_URL } });
    const fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    const { authClient } = await import("./auth-client");

    await authClient.signIn.email({ email: "a@example.com", password: "x" });

    const [target] = fetchMock.mock.calls[0] as unknown as [string | URL];
    expect(String(target)).toBe(`${PUBLIC_URL}/api/auth/sign-in/email`);
  });
});
