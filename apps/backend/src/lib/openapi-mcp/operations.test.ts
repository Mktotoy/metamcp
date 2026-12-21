import { describe, expect, it } from "vitest";

import { declaredBaseUrl } from "./base-url";
import { compileTools } from "./operations";
import { parseSpecText } from "./spec-parse";

const OAS3 = JSON.stringify({
  openapi: "3.0.0",
  info: { title: "Pets" },
  servers: [
    {
      url: "https://{env}.example.com/v1",
      variables: { env: { default: "api" } },
    },
  ],
  components: {
    schemas: {
      Pet: {
        type: "object",
        properties: {
          name: { type: "string" },
          child: { $ref: "#/components/schemas/Pet" },
        },
      },
    },
  },
  paths: {
    "/pets/{id}": {
      parameters: [{ name: "id", in: "path", schema: { type: "string" } }],
      get: {
        operationId: "getPet",
        summary: "Get a pet",
        parameters: [{ name: "fields", in: "query" }],
      },
      put: {
        operationId: "getPet",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/Pet" },
            },
          },
        },
      },
    },
  },
});

const SWAGGER2 = `
swagger: "2.0"
info: { title: Legacy }
host: legacy.example.com
basePath: /api
schemes: [https]
paths:
  /items:
    post:
      parameters:
        - { name: X-Trace, in: header, type: string }
        - { name: payload, in: body, required: true, schema: { type: object } }
`;

describe("OpenAPI compilation", () => {
  it("compiles OAS3 operations with refs, path params and unique names", () => {
    const doc = parseSpecText(OAS3);
    const tools = compileTools(doc);
    expect(tools.map((t) => t.name)).toEqual(["getPet", "getPet_2"]);
    const [get, put] = tools;
    expect(get.params).toEqual([
      { key: "id", name: "id", in: "path", required: true },
      { key: "fields", name: "fields", in: "query", required: false },
    ]);
    expect(get.description).toContain("Get a pet");
    expect(put.hasBody).toBe(true);
    expect(put.bodyRequired).toBe(true);
    const body = (put.inputSchema.properties as Record<string, any>).body;
    expect(body.properties.child.description).toBe("(recursive schema)");
    expect(declaredBaseUrl(doc)).toBe("https://api.example.com/v1");
  });

  it("compiles Swagger 2 YAML with body and header params", () => {
    const doc = parseSpecText(SWAGGER2);
    const [tool] = compileTools(doc);
    expect(tool.name).toBe("post_items");
    expect(tool.params).toEqual([
      { key: "X-Trace", name: "X-Trace", in: "header", required: false },
    ]);
    expect(tool.hasBody).toBe(true);
    expect(declaredBaseUrl(doc)).toBe("https://legacy.example.com/api");
  });

  it("refuses documents that are not OpenAPI", () => {
    expect(() => parseSpecText('{"hello":1}')).toThrow(/Not an OpenAPI/);
    expect(() => parseSpecText("")).toThrow(/empty/);
  });
});
