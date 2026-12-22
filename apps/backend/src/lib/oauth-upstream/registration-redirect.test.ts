import {
  InvalidClientMetadataError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { describe, expect, it } from "vitest";

import type { StoredClientInformation } from "./meta";
import { isRegistrationRefusal, reusableMeta } from "./registration-redirect";

const AS = "https://auth.example.com/";
const stored = (loopback: boolean, auth = AS): StoredClientInformation =>
  ({
    client_id: "abc",
    metamcp: {
      auth_server_url: auth,
      redirect_uri: loopback
        ? "http://127.0.0.1:33418/fe-oauth/callback"
        : "https://gw.example.com/fe-oauth/callback",
      loopback,
    },
  }) as unknown as StoredClientInformation;

describe("isRegistrationRefusal", () => {
  it("counts an upstream OAuth error as a refusal", () => {
    expect(
      isRegistrationRefusal(new InvalidClientMetadataError("bad redirect")),
    ).toBe(true);
  });

  it("does not count a network failure as a refusal", () => {
    expect(isRegistrationRefusal(new TypeError("fetch failed"))).toBe(false);
  });
});

describe("reusableMeta", () => {
  it("reuses a gateway-callback registration for the same server", () => {
    expect(reusableMeta(stored(false), AS)?.loopback).toBe(false);
  });

  it("never reuses a loopback registration", () => {
    expect(reusableMeta(stored(true), AS)).toBeUndefined();
  });

  it("does not reuse a registration for another authorization server", () => {
    expect(reusableMeta(stored(false), "https://other.example.com/")).toBe(
      undefined,
    );
  });

  it("returns nothing without a stored registration", () => {
    expect(reusableMeta(null, AS)).toBeUndefined();
  });
});
