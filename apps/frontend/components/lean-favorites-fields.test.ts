import { describe, expect, it } from "vitest";

import { listedToolName } from "./lean-favorites-fields";

describe("listedToolName", () => {
  it("drops the characters the gateway drops from a server name", () => {
    expect(listedToolName("Union Indépendants", "read")).toBe(
      "UnionIndpendants__read",
    );
    expect(listedToolName("google-vf_2", "read")).toBe("google-vf_2__read");
  });
});
