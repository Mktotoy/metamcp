import { describe, expect, it } from "vitest";

import { adminMcpOrigin, adminMcpServedOn, isAdminMcpResource } from "./hosts";

describe("adminMcpServedOn", () => {
  const names = "relay.tailnet.test, Relay.Lan.test";

  it.each([
    ["the named host", { host: "relay.tailnet.test" }, names, true],
    ["another case and a port", { host: "relay.LAN.test:443" }, names, true],
    [
      "the forwarded host, not the proxy's own",
      { host: "localhost:12009", "x-forwarded-host": "relay.lan.test" },
      names,
      true,
    ],
    [
      "a public host behind a proxy on a named one",
      { host: "relay.lan.test", "x-forwarded-host": "relay.example.test" },
      names,
      false,
    ],
    ["a longer name", { host: "relay.lan.test.evil.test" }, names, false],
    ["no host", {}, names, false],
    ["nothing configured", { host: "relay.lan.test" }, "", false],
    ["an empty host and an empty entry", { host: "" }, " , ", false],
  ])("%s", (_label, headers, configured, served) => {
    expect(adminMcpServedOn(headers, configured)).toBe(served);
  });

  it("is off when the variable is unset", () => {
    expect(adminMcpServedOn({ host: "relay.lan.test" }, undefined)).toBe(false);
  });
});

describe("isAdminMcpResource", () => {
  const names = "relay.tailnet.test";

  it.each([
    ["https://relay.tailnet.test/admin-mcp", true],
    ["https://RELAY.tailnet.test:8443/admin-mcp", true],
    ["https://relay.example.test/admin-mcp", false],
    ["https://relay.tailnet.test/admin-mcp/", false],
    ["https://relay.tailnet.test/metamcp/a/mcp", false],
    ["https://relay.tailnet.test/admin-mcp?x=1", false],
    ["https://relay.tailnet.test@evil.test/admin-mcp", false],
    ["https://x@relay.tailnet.test/admin-mcp", false],
    ["ftp://relay.tailnet.test/admin-mcp", false],
    ["admin-mcp", false],
    [["https://relay.tailnet.test/admin-mcp"], false],
    [undefined, false],
  ])("%s", (resource, expected) => {
    expect(isAdminMcpResource(resource, names)).toBe(expected);
  });

  it("names nothing when no host is configured", () => {
    expect(isAdminMcpResource("https://relay.tailnet.test/admin-mcp", "")).toBe(
      false,
    );
  });
});

describe("adminMcpOrigin", () => {
  const host = { "x-forwarded-host": "Relay.Lan.test:8443", host: "app" };
  const secure = "https://relay.lan.test:8443";
  const plain = "http://relay.lan.test:8443";

  it.each([
    ["the proxy's scheme", "https", "http://app.test", secure],
    ["the first of several", "http, https", "https://app.test", plain],
    ["APP_URL's without a proxy", undefined, "http://app.test", plain],
    ["https when nothing says", undefined, "", secure],
    ["https for anything else", 'x"', "http://app.test", secure],
  ])("uses %s", (_label, proto, appUrl, origin) => {
    const headers = {
      ...host,
      ...(proto ? { "x-forwarded-proto": proto } : {}),
    };
    expect(adminMcpOrigin(headers, appUrl)).toBe(origin);
  });
});
