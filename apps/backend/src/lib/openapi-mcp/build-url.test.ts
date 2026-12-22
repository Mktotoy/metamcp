import { describe, expect, it } from "vitest";

import { buildRequest } from "./build-url";
import type { CompiledParam, CompiledTool } from "./types";

const BASE = "https://api.example.com/v1";
const param = (p: Partial<CompiledParam>): CompiledParam => ({
  key: "p",
  name: "p",
  in: "query",
  required: false,
  ...p,
});
const tool = (path: string, ...params: CompiledParam[]): CompiledTool => ({
  name: "t",
  description: "",
  method: "GET",
  path,
  params,
  hasBody: false,
  inputSchema: { type: "object" },
});
const query = (style: CompiledParam["style"], value: unknown) =>
  decodeURIComponent(
    buildRequest(BASE, tool("/x", param({ style })), { p: value }).url.split(
      "?",
    )[1],
  );

describe("buildRequest", () => {
  const inPath = param({ key: "id", name: "id", in: "path", required: true });

  it.each(["..", ".", "%2e%2e", "../../admin", "a/../../b", "..\\x", "?x=1#"])(
    "keeps the path parameter %j on the chosen route",
    (id) => {
      const t = tool("/users/{id}/notes", inPath);
      let url: URL;
      try {
        url = new URL(buildRequest(BASE, t, { id }).url);
      } catch (error) {
        expect((error as Error).message).toMatch(/path parameter/);
        return;
      }
      expect(url.origin).toBe("https://api.example.com");
      expect(url.pathname).toMatch(/^\/v1\/users\/[^/]+\/notes$/);
      expect(url.search).toBe("");
    },
  );

  it("refuses dot segments built from two parameters", () => {
    const t = tool(
      "/a/{x}{y}/b",
      param({ key: "x", name: "x", in: "path" }),
      param({ key: "y", name: "y", in: "path" }),
    );
    expect(() => buildRequest(BASE, t, { x: ".", y: "." })).toThrow(
      /path parameter/,
    );
  });

  it("never lets an argument replace the credential", () => {
    const t = tool(
      "/x",
      param({ key: "h", name: "x-api-KEY", in: "header" }),
      param({ key: "q", name: "key" }),
    );
    const args = { h: "forged", q: "forged" };
    const header = buildRequest(BASE, t, args, {
      in: "header",
      name: "X-Api-Key",
      value: "real",
    });
    expect(header.headers).toEqual({ "x-api-key": "real" });
    const inQuery = buildRequest(BASE, t, args, {
      in: "query",
      name: "key",
      value: "real",
    });
    expect(new URL(inQuery.url).searchParams.getAll("key")).toEqual(["real"]);
  });

  it("writes arrays and objects in the declared style", () => {
    expect(query(undefined, ["a", "b"])).toBe("p=a&p=b");
    expect(query("csv", ["a", "b"])).toBe("p=a,b");
    expect(query("pipes", ["a", "b"])).toBe("p=a|b");
    expect(query("deepObject", { a: { b: 1 } })).toBe("p[a][b]=1");
    expect(query("json", { a: 1 })).toBe('p={"a":1}');
    expect(query(undefined, { a: 1 })).toBe("a=1");
  });

  it("keeps a query the path itself declares, and sends cookies", () => {
    const t = tool(
      "/x?action=list",
      param({}),
      param({ key: "c", name: "sid", in: "cookie" }),
    );
    const { url, headers } = buildRequest(BASE, t, { p: 1, c: "a b" });
    expect(url).toBe(`${BASE}/x?action=list&p=1`);
    expect(headers).toEqual({ cookie: "sid=a%20b" });
  });
});
