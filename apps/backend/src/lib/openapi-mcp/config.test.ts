import { describe, expect, it } from "vitest";

import { configFromEnv, configToEnv } from "./config";

describe("OpenAPI config in env", () => {
  it("round-trips through env strings", () => {
    const cfg = {
      id: "0b1c2d3e-0000-4000-8000-000000000000",
      baseUrl: "https://api.example.com",
      tools: [],
      auth: { in: "query" as const, name: "api_key", value: "enc:v1:abc" },
    };
    const env = configToEnv(cfg);
    for (const v of Object.values(env)) expect(v).not.toMatch(/[\n=]/);
    expect(configFromEnv(env)).toEqual(cfg);
  });

  it("returns null for a row that is not an OpenAPI server", () => {
    expect(configFromEnv({ FOO: "bar" })).toBeNull();
    expect(configFromEnv(null)).toBeNull();
  });
});
