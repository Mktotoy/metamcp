import { describe, expect, it } from "vitest";

import { favoriteTools } from "./lean-favorites";
import type { LeanListing } from "./lean-listing";

const tool = (name: string) => ({
  name,
  inputSchema: { type: "object" as const },
});

const listing = (entries: [string, string][]): LeanListing => {
  const origins = new Map<string, string[]>();
  for (const [name, origin] of entries) {
    origins.set(name, [...(origins.get(name) ?? []), origin]);
  }
  return { tools: entries.map(([n]) => tool(n)), unavailable: 0, origins };
};

const LISTING = listing([
  ["d__z", "d__z"],
  ["d__a", "d__a"],
  ["d__renamed", "d__b"],
  ["d__c", "d__c"],
]);
const names = (pinned: string[], ranked: string[], count: number) =>
  favoriteTools(LISTING, { pinned, ranked, count }).map((t) => t.name);

describe("favoriteTools", () => {
  it("lists the pinned tools and the best ranked ones, in name order", () => {
    expect(names(["d__z"], ["d__c", "d__a", "d__b"], 1)).toEqual([
      "d__c",
      "d__z",
    ]);
  });

  it("fills the place of a tool the listing does not hold", () => {
    expect(names(["gone__x"], ["gone__y", "d__a"], 1)).toEqual(["d__a"]);
  });

  it("does not spend a ranked place on a pinned tool", () => {
    expect(names(["d__a"], ["d__a", "d__c"], 1)).toEqual(["d__a", "d__c"]);
  });

  it("finds a renamed tool by either name, once", () => {
    expect(names(["d__b"], ["d__renamed"], 5)).toEqual(["d__renamed"]);
  });

  it("leaves out a name two tools share, and ranked tools at zero", () => {
    const shared = listing([
      ["d__same", "d__one"],
      ["d__same", "d__two"],
    ]);
    const favorites = { pinned: ["d__same"], ranked: ["d__one"], count: 5 };
    expect(favoriteTools(shared, favorites)).toEqual([]);
    expect(names([], ["d__a"], 0)).toEqual([]);
  });
});
