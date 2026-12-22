import { describe, expect, it } from "vitest";

import { ancestorsInOrder, childClosingLoop } from "./namespace-include-graph";

const edge = (parent: string, child: string) => ({ parent, child });

describe("ancestorsInOrder", () => {
  it("is empty for a namespace nothing includes", () => {
    expect(ancestorsInOrder([edge("a", "b")], "a")).toEqual([]);
  });

  it("lists each ancestor after its own children, on a diamond", () => {
    // top includes left and right and also base directly; both include base.
    const edges = [
      edge("a-top", "base"),
      edge("a-top", "left"),
      edge("a-top", "right"),
      edge("left", "base"),
      edge("right", "base"),
    ];
    const order = ancestorsInOrder(edges, "base");
    expect([...order].sort()).toEqual(["a-top", "left", "right"]);
    expect(order.at(-1)).toBe("a-top");
  });

  it("ends on a stored loop instead of hanging", () => {
    const edges = [edge("a", "b"), edge("b", "a"), edge("a", "c")];
    expect(ancestorsInOrder(edges, "c").sort()).toEqual(["a", "b"]);
  });
});

describe("childClosingLoop", () => {
  const edges = [edge("all", "work"), edge("work", "google")];

  it("names the namespace itself and any namespace above it", () => {
    expect(childClosingLoop(edges, "work", ["work"])).toBe("work");
    expect(childClosingLoop(edges, "google", ["x", "all"])).toBe("all");
  });

  it("accepts a second path to the same namespace", () => {
    expect(childClosingLoop(edges, "all", ["google"])).toBeUndefined();
  });
});
