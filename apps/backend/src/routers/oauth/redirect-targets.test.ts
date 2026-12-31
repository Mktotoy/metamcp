import type { AllowedRedirect } from "@repo/zod-types";
import { afterEach, describe, expect, it } from "vitest";

import {
  platformState,
  REDIRECT_PLATFORMS,
  switchPlatform,
} from "./redirect-platforms";
import { normalizeRedirectTarget, setSavedRedirects } from "./redirect-targets";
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

  it("stores every platform address as written", () => {
    for (const target of REDIRECT_PLATFORMS.flatMap((p) => p.targets)) {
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

  it("accepts what each main platform is there for", () => {
    setSavedRedirects(
      REDIRECT_PLATFORMS.reduce<AllowedRedirect[]>(
        (list, platform) => switchPlatform(platform, true, list),
        [],
      ),
    );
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

  it("refuses an entry that is switched off", () => {
    setSavedRedirects([{ label: "", target: "a.example", enabled: false }]);
    expect(ok("https://a.example/cb")).toBe(false);
  });
});

describe("switchPlatform", () => {
  const platform = (id: string) => {
    const found = REDIRECT_PLATFORMS.find((p) => p.id === id);
    if (!found) throw new Error(`no platform ${id}`);
    return found;
  };
  const claude = platform("claude");
  const gemini = platform("gemini");
  const entry = (target: string) => ({ label: "", target });

  it("has unique ids, and no address in two platforms", () => {
    const ids = REDIRECT_PLATFORMS.map((p) => p.id);
    const targets = REDIRECT_PLATFORMS.flatMap((p) => p.targets);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(targets).size).toBe(targets.length);
  });

  it("adds every address, then takes them all away", () => {
    const own = [entry("https://mine.example/cb")];
    const on = switchPlatform(gemini, true, own);
    expect(platformState(gemini, on)).toBe("on");
    expect(on).toHaveLength(3);
    expect(switchPlatform(gemini, true, on)).toEqual(on);
    expect(switchPlatform(gemini, false, on)).toEqual(own);
  });

  it("reports a platform only some of whose addresses are accepted", () => {
    const some = [entry(claude.targets[0] ?? "")];
    expect(platformState(claude, some)).toBe("partial");
    expect(switchPlatform(claude, true, some)).toHaveLength(2);
  });

  it("does not take one exact address for everything below it", () => {
    const base = "https://oauth-redirect.googleusercontent.com";
    expect(
      platformState(gemini, [entry(`${base}/r/`), entry(`${base}/a/`)]),
    ).toBe("off");
  });

  it("switches off a wider entry that would still let the platform in", () => {
    const wide = [entry("claude.ai"), entry("claude.com")];
    expect(platformState(claude, wide)).toBe("on");
    const off = switchPlatform(claude, false, wide);
    expect(platformState(claude, off)).toBe("off");
    expect(off).toEqual(wide.map((e) => ({ ...e, enabled: false })));
  });

  it("does not move another platform the wider entry let in", () => {
    const other = { ...gemini, id: "x", targets: ["https://chatgpt.com/x"] };
    const chatgpt = platform("chatgpt");
    const off = switchPlatform(other, false, [entry("chatgpt.com")]);
    expect(platformState(other, off)).toBe("off");
    expect(platformState(chatgpt, off)).toBe("on");
  });
});
