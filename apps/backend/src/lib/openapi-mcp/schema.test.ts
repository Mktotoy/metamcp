import { describe, expect, it } from "vitest";

import { toToolSchema } from "./schema";
import type { Json } from "./types";

const docWith = (schemas: Json): Json => ({ components: { schemas } });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

describe("toToolSchema", () => {
  it("stays within its budget when shared models multiply", () => {
    // Each level refers ten times to the next: 10^8 nodes once inlined.
    const schemas: Json = { L8: { type: "string" } };
    for (let i = 7; i >= 0; i -= 1) {
      schemas[`L${i}`] = {
        type: "object",
        properties: Object.fromEntries(
          Array.from({ length: 10 }, (_, k) => [`p${k}`, ref(`L${i + 1}`)]),
        ),
      };
    }
    const out = toToolSchema(docWith(schemas), ref("L0"), 600);
    expect(JSON.stringify(out).length).toBeLessThan(60_000);
    expect(Object.keys(out.properties as Json)).toHaveLength(10);
  });

  it("cuts a cycle and keeps the type of what it cut", () => {
    const doc = docWith({
      Node: { type: "object", properties: { next: ref("Node") } },
    });
    const out = toToolSchema(doc, ref("Node"), 100) as any;
    expect(out.properties.next.type).toBe("object");
    expect(out.properties.next.description).toMatch(/recursive/);
  });

  it("survives a YAML document whose anchors form a cycle", () => {
    const node: Json = { type: "object" };
    node.properties = { self: node };
    expect(toToolSchema({}, node, 600).type).toBe("object");
  });

  it("translates the OpenAPI 3.0 forms JSON Schema refuses", () => {
    const out = toToolSchema(
      {},
      {
        type: "object",
        required: ["n", "id"],
        "x-internal": true,
        example: {},
        properties: {
          n: { type: "integer", minimum: 0, exclusiveMinimum: true },
          s: { type: "string", nullable: true, enum: ["a"] },
          id: { type: "string", readOnly: true },
          example: { type: "string" },
        },
      },
      100,
    );
    expect(out).toEqual({
      type: "object",
      required: ["n"],
      properties: {
        n: { type: "integer", exclusiveMinimum: 0 },
        s: { type: ["string", "null"], enum: ["a", null] },
        example: { type: "string" },
      },
    });
  });

  it("does not follow a remote reference", () => {
    expect(toToolSchema({}, { $ref: "https://evil.test/a.json" }, 10)).toEqual(
      {},
    );
  });
});
