import { describe, expect, it } from "vitest";

import { adminMcpServedOn } from "./hosts";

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
