import type { NamespaceWeight } from "@repo/zod-types";
import { describe, expect, it } from "vitest";

import { heaviestEndpoint } from "./tool-weight";

const weight = (...chars: number[]): NamespaceWeight => ({
  namespaceUuid: "n",
  tools: 9,
  servedTools: 9,
  servedChars: 900,
  servers: [],
  endpoints: chars.map((listedChars, i) => ({
    endpointUuid: String(i),
    endpointName: `e${i}`,
    lean: listedChars < 900,
    listedTools: 1,
    listedChars,
  })),
});

describe("heaviestEndpoint", () => {
  it("picks the endpoint that lists the most", () => {
    expect(heaviestEndpoint(weight(100, 900, 200))?.lean).toBe(false);
    expect(heaviestEndpoint(weight(100, 200))?.listedChars).toBe(200);
  });

  it("has none for a namespace no endpoint serves", () => {
    expect(heaviestEndpoint(weight())).toBeUndefined();
  });
});
