import { describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({ db: {} }));

import { listedFavorites } from "./namespace-weights";

const tool = (original: string, listed = original) => ({
  original,
  listed,
  chars: 1,
});
const names = (tools: { listed: string }[]) => tools.map((t) => t.listed);

describe("listedFavorites", () => {
  const served = [tool("s__a"), tool("s__b", "s__renamed"), tool("s__c")];

  it("lists every pin served, then the most used up to the count", () => {
    expect(
      names(listedFavorites(served, ["s__c"], ["s__c", "s__a", "s__b"], 1)),
    ).toEqual(["s__c", "s__a"]);
  });

  it("finds a renamed tool by either name, once", () => {
    expect(
      names(listedFavorites(served, ["s__b", "s__renamed"], [], 0)),
    ).toEqual(["s__renamed"]);
  });

  it("leaves out a favorite the namespace does not serve", () => {
    expect(listedFavorites(served, ["s__gone"], ["s__gone"], 5)).toEqual([]);
  });
});
