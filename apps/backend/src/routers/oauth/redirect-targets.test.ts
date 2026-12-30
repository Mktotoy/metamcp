import { afterEach, describe, expect, it } from "vitest";

import {
  normalizeRedirectTarget,
  REDIRECT_PRESETS,
  setSavedRedirects,
} from "./redirect-targets";
import {
  DCR_REDIRECT_URI_ALLOWED_HOSTS_ENV,
  isAllowedRedirectUri,
} from "./utils";

const ok = (uri: string) => isAllowedRedirectUri(uri).ok;
const save = (...targets: string[]) =>
  setSavedRedirects(targets.map((target) => ({ label: "", target })));

afterEach(() => {
  setSavedRedirects(null);
  delete process.env[DCR_REDIRECT_URI_ALLOWED_HOSTS_ENV];
});

describe("normalizeRedirectTarget", () => {
  it.each([
    ["Claude.AI", "claude.ai"],
    [" https://A.example/Cb ", "https://a.example/Cb"],
    ["https://a.example/r/*", "https://a.example/r/*"],
    ["https://a.example/*", "https://a.example/*"],
    ["https://a.example:8443/cb?x=1", "https://a.example:8443/cb?x=1"],
  ])("accepts %s", (raw, stored) => {
    expect(normalizeRedirectTarget(raw)).toBe(stored);
  });

  it.each([
    "",
    "*",
    "*.example.com",
    "https://*.example.com/cb",
    "https://a.example/*/cb",
    "https://a.example/cb*",
    "https://a.example/cb?x=/*",
    "http://a.example/cb",
    "javascript://a.example/cb",
    "https://user@a.example/cb",
    "https://a.example/cb#x",
    "a.example/cb",
    "a.example:8443",
    "a b",
  ])("refuses %j", (raw) => {
    expect(normalizeRedirectTarget(raw)).toBeNull();
  });

  it("stores every preset as written", () => {
    for (const { target } of REDIRECT_PRESETS) {
      expect(normalizeRedirectTarget(target)).toBe(target);
    }
  });
});

describe("isAllowedRedirectUri with a saved list", () => {
  it("accepts only the exact address of a URL entry", () => {
    save("https://a.example/cb");
    expect(ok("https://a.example/cb")).toBe(true);
    expect(ok("https://a.example/cb/")).toBe(false);
    expect(ok("https://a.example/cb?next=x")).toBe(false);
    expect(ok("https://a.example/other")).toBe(false);
  });

  it("keeps a wildcard entry below its path, on its host and port", () => {
    save("https://a.example/r/*");
    expect(ok("https://a.example/r/one")).toBe(true);
    expect(ok("https://a.example/r/../steal")).toBe(false);
    expect(ok("https://a.example/r/%2e%2e/steal")).toBe(false);
    expect(ok("https://a.example/rogue")).toBe(false);
    expect(ok("https://a.example:8443/r/one")).toBe(false);
    expect(ok("https://a.example.evil.com/r/one")).toBe(false);
  });

  it("replaces the environment list, even when empty, and never loopback", () => {
    process.env[DCR_REDIRECT_URI_ALLOWED_HOSTS_ENV] = "env.example";
    expect(ok("https://env.example/cb")).toBe(true);
    save();
    expect(ok("https://env.example/cb")).toBe(false);
    expect(ok("https://claude.ai/cb")).toBe(false);
    expect(ok("http://127.0.0.1:5000/cb")).toBe(true);
  });

  it("accepts what each preset is there for", () => {
    setSavedRedirects(REDIRECT_PRESETS);
    for (const uri of [
      "https://claude.ai/api/mcp/auth_callback",
      "https://claude.com/api/mcp/auth_callback",
      "https://chatgpt.com/connector_platform_oauth_redirect",
      "https://chatgpt.com/connector/oauth/XuuuHAzzHOni",
      "https://callback.mistral.ai/v1/integrations_auth/oauth2_callback",
      "https://oauth-redirect.googleusercontent.com/r/project",
    ]) {
      expect(ok(uri), uri).toBe(true);
    }
    expect(ok("https://chatgpt.com/share/x")).toBe(false);
  });
});
