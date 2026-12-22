import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  openSecret,
  suggestAuth,
  toUpstreamAuth,
  withoutAuthParam,
} from "./auth";
import type { CompiledTool } from "./types";

beforeEach(() =>
  vi.stubEnv("M365_TOKEN_KEK", Buffer.alloc(32, 7).toString("base64")),
);
afterEach(() => vi.unstubAllEnvs());

describe("upstream credential", () => {
  it("builds the header for bearer and basic, sealed", () => {
    const bearer = toUpstreamAuth({ kind: "bearer", value: "Bearer abc" });
    expect(bearer.value).not.toContain("abc");
    expect(openSecret(bearer.value)).toBe("Bearer abc");
    const basic = toUpstreamAuth({ kind: "basic", value: "u:p" });
    expect(openSecret(basic.value)).toBe("Basic dTpw");
    expect(
      toUpstreamAuth({ kind: "query", name: "key", value: "k" }),
    ).toMatchObject({ in: "query", name: "key" });
  });

  it("suggests what the document asks for", () => {
    const schemes = {
      cookie: { type: "apiKey", in: "cookie", name: "sid" },
      key: { type: "apiKey", in: "header", name: "X-Api-Key" },
      http: { type: "http", scheme: "bearer" },
    };
    const doc = { components: { securitySchemes: schemes } };
    expect(suggestAuth(doc)).toEqual({ kind: "header", name: "X-Api-Key" });
    expect(suggestAuth({ ...doc, security: [{ http: [] }] })).toEqual({
      kind: "bearer",
    });
    expect(suggestAuth({})).toBeUndefined();
  });

  it("hides the credential's own parameter from the model", () => {
    const tool: CompiledTool = {
      name: "t",
      description: "",
      method: "GET",
      path: "/",
      hasBody: false,
      params: [
        { key: "token", name: "token", in: "query", required: true },
        { key: "q", name: "q", in: "query", required: false },
      ],
      inputSchema: {
        type: "object",
        properties: { token: {}, q: {} },
        required: ["token"],
      },
    };
    const out = withoutAuthParam(tool, {
      in: "query",
      name: "token",
      value: "",
    });
    expect(out.params.map((p) => p.key)).toEqual(["q"]);
    expect(out.inputSchema).toEqual({ type: "object", properties: { q: {} } });
    expect(withoutAuthParam(tool, undefined)).toBe(tool);
  });
});
