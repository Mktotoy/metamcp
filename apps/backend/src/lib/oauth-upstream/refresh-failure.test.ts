import {
  InvalidClientError,
  InvalidGrantError,
  ServerError,
  TemporarilyUnavailableError,
  TooManyRequestsError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { describe, expect, it } from "vitest";

import { refusalNeedsReauth } from "./refresh-failure";

describe("refusalNeedsReauth", () => {
  it("flags a grant the authorization server refused", () => {
    expect(refusalNeedsReauth(new InvalidGrantError("revoked"))).toBe(true);
    expect(refusalNeedsReauth(new InvalidClientError("gone"))).toBe(true);
  });

  it("keeps the grant on transient upstream failures", () => {
    expect(refusalNeedsReauth(new ServerError("500"))).toBe(false);
    expect(refusalNeedsReauth(new TemporarilyUnavailableError("busy"))).toBe(
      false,
    );
    expect(refusalNeedsReauth(new TooManyRequestsError("slow"))).toBe(false);
  });

  it("keeps the grant on network errors and anything not an OAuth response", () => {
    expect(refusalNeedsReauth(new TypeError("fetch failed"))).toBe(false);
    expect(refusalNeedsReauth(new Error("timeout"))).toBe(false);
    expect(refusalNeedsReauth("boom")).toBe(false);
  });
});
