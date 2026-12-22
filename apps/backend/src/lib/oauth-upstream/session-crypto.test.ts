import { randomBytes } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  openClientInformation,
  openTokens,
  sealClientInformation,
  sealTokens,
} from "./session-crypto";

const KEK = randomBytes(32).toString("base64");
const tokens = {
  access_token: "access-token-in-clear",
  token_type: "Bearer",
  refresh_token: "refresh-token-in-clear",
};

describe("upstream OAuth session crypto", () => {
  afterEach(() => {
    delete process.env.M365_TOKEN_KEK;
  });

  it("seals tokens with the KEK and opens them back", () => {
    process.env.M365_TOKEN_KEK = KEK;
    const sealed = sealTokens(tokens) as unknown as { enc: string };
    expect(sealed.enc.startsWith("enc:v1:")).toBe(true);
    expect(JSON.stringify(sealed)).not.toContain("in-clear");
    expect(openTokens(sealed)).toEqual(tokens);
  });

  it("keeps tokens in clear without a KEK, and reads legacy rows", () => {
    expect(sealTokens(tokens)).toEqual(tokens);
    expect(openTokens(tokens)).toEqual(tokens);
  });

  it("returns null for tokens sealed under another key", () => {
    process.env.M365_TOKEN_KEK = KEK;
    const sealed = sealTokens(tokens);
    process.env.M365_TOKEN_KEK = randomBytes(32).toString("base64");
    expect(openTokens(sealed)).toBeNull();
  });

  it("seals only the client_secret of client information", () => {
    process.env.M365_TOKEN_KEK = KEK;
    const info = {
      client_id: "c1",
      client_secret: "s3cret",
      metamcp: { a: 1 },
    };
    const sealed = sealClientInformation(info);
    expect(sealed.client_id).toBe("c1");
    expect(sealed.client_secret.startsWith("enc:v1:")).toBe(true);
    expect(openClientInformation(sealed)).toEqual(info);
    expect(sealClientInformation({ client_id: "c2" })).toEqual({
      client_id: "c2",
    });
  });
});
