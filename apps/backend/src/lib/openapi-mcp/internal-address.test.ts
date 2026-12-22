/** Who may call `/openapi-mcp`, and the address the pool calls it at. */
import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/utils/logger", () => ({ default: { info: vi.fn() } }));

import { internalBase, internalCallersOnly } from "./internal-address";

afterEach(() => vi.unstubAllEnvs());

describe("internalBase", () => {
  it.each([
    [{}, "http://127.0.0.2:12008"],
    [{ GATEWAY_DEV_PORT: "12009" }, "http://127.0.0.2:12009"],
    [{ OPENAPI_MCP_INTERNAL_BASE: "http://gw:80/" }, "http://gw:80"],
  ])("%o gives %s", (env, base) => {
    expect(internalBase(env)).toBe(base);
  });
});

describe("internalCallersOnly", () => {
  function call(remoteAddress: string) {
    const next = vi.fn();
    const res = { status: vi.fn().mockReturnThis(), end: vi.fn() };
    internalCallersOnly(
      { socket: { remoteAddress } } as Request,
      res as unknown as Response,
      next,
    );
    return { passed: next.mock.calls.length === 1, status: res.status };
  }

  it.each(["127.0.0.1", "127.0.0.2", "::1", "::ffff:127.0.0.1"])(
    "lets %s through",
    (address) => {
      expect(call(address).passed).toBe(true);
    },
  );

  it.each(["172.18.0.4", "::ffff:10.0.0.1", "203.0.113.127", "12.127.0.1"])(
    "answers 404 to %s",
    (address) => {
      const { passed, status } = call(address);
      expect(passed).toBe(false);
      expect(status).toHaveBeenCalledWith(404);
    },
  );

  it("leaves it to the bearer token when the address was set", () => {
    vi.stubEnv("OPENAPI_MCP_INTERNAL_BASE", "http://gw:12008");
    expect(call("172.18.0.4").passed).toBe(true);
  });
});
