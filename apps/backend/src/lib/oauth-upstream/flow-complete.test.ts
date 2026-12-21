import { describe, expect, it, vi } from "vitest";

vi.mock("../../db/repositories", () => ({ oauthSessionsRepository: {} }));
vi.mock("./token-refresh", () => ({ forgetCachedToken: vi.fn() }));

import { parseCallback } from "./flow-complete";

describe("parseCallback", () => {
  it("reads a pasted loopback URL", () => {
    expect(
      parseCallback(
        "http://127.0.0.1:33418/fe-oauth/callback?code=abc&state=xyz",
      ),
    ).toEqual({ code: "abc", state: "xyz" });
  });

  it("reads a raw query string", () => {
    expect(parseCallback("?code=c&state=s")).toEqual({ code: "c", state: "s" });
  });

  it("surfaces an upstream error and refuses a URL without code", () => {
    expect(() => parseCallback("?error=access_denied&state=s")).toThrow(
      /access_denied/,
    );
    expect(() => parseCallback("http://127.0.0.1/cb?state=s")).toThrow(
      /no code/,
    );
  });
});
