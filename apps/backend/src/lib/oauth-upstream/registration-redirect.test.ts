import { InvalidClientMetadataError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { describe, expect, it } from "vitest";

import type { StoredClientInformation } from "./meta";
import {
  isRegistrationRateLimited,
  isRegistrationRefusal,
  registrationToReuse,
  reusableMeta,
} from "./registration-redirect";

const LOOPBACK = "http://127.0.0.1:33418/fe-oauth/callback";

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
    expect(reusableMeta(stored(false), AS, LOOPBACK)?.loopback).toBe(false);
  });

  it("reuses a loopback registration while the loopback redirect is unchanged", () => {
    expect(reusableMeta(stored(true), AS, LOOPBACK)?.loopback).toBe(true);
  });

  it("does not reuse a loopback registration made with another redirect", () => {
    expect(
      reusableMeta(stored(true), AS, "http://127.0.0.1:9999/fe-oauth/callback"),
    ).toBeUndefined();
  });

  it("does not reuse a registration for another authorization server", () => {
    expect(
      reusableMeta(stored(false), "https://other.example.com/", LOOPBACK),
    ).toBe(undefined);
  });

  it("returns nothing without a stored registration", () => {
    expect(reusableMeta(null, AS, LOOPBACK)).toBeUndefined();
  });
});

describe("registrationToReuse", () => {
  it("reuses the stored registration when no fresh one is asked for", () => {
    expect(
      registrationToReuse(stored(false), AS, LOOPBACK, false)?.loopback,
    ).toBe(false);
  });

  it("registers anew when the person asks for a fresh registration, even if one could be reused", () => {
    expect(
      registrationToReuse(stored(false), AS, LOOPBACK, true),
    ).toBeUndefined();
    expect(
      registrationToReuse(stored(true), AS, LOOPBACK, true),
    ).toBeUndefined();
  });
});

describe("isRegistrationRateLimited", () => {
  it("recognises the upstream's client-registration limit message", () => {
    expect(
      isRegistrationRateLimited(
        new Error(
          "You have exceeded the rate limit for client registration requests",
        ),
      ),
    ).toBe(true);
  });

  it("does not treat other errors as a limit", () => {
    expect(
      isRegistrationRateLimited(new Error("invalid_client_metadata")),
    ).toBe(false);
  });
});
