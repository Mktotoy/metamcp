import { describe, expect, it } from "vitest";

import { matchesToolFilters, toolsToSwitch } from "./namespace-tool-filter";

const read = { serverUuid: "s1", annotations: { readOnlyHint: true } };
const destroy = { serverUuid: "s2", annotations: { destructiveHint: true } };
const silent = { serverUuid: "s1", annotations: null };

describe("matchesToolFilters", () => {
  const select = (filters: Parameters<typeof matchesToolFilters>[1]) =>
    [read, destroy, silent].filter((tool) => matchesToolFilters(tool, filters));

  it("filters by server and by what the annotations declare", () => {
    expect(select({})).toEqual([read, destroy, silent]);
    expect(select({ serverUuid: "s1" })).toEqual([read, silent]);
    expect(select({ access: "read_only" })).toEqual([read]);
    expect(select({ access: "not_read_only" })).toEqual([destroy, silent]);
    expect(select({ access: "destructive" })).toEqual([destroy]);
    expect(select({ serverUuid: "s1", access: "destructive" })).toEqual([]);
  });

  it("puts the namespace's annotations over the server's", () => {
    const corrected = { ...read, overrideAnnotations: { readOnlyHint: false } };
    expect(matchesToolFilters(corrected, { access: "read_only" })).toBe(false);
  });
});

describe("toolsToSwitch", () => {
  it("keeps saved tools that are not already in the wanted state", () => {
    const tools = [
      { uuid: "a", status: "ACTIVE" },
      { uuid: "b", status: "INACTIVE" },
      { status: "ACTIVE" }, // seen on the server, not saved yet
    ];
    expect(toolsToSwitch(tools, "INACTIVE")).toEqual(["a"]);
    expect(toolsToSwitch(tools, "ACTIVE")).toEqual(["b"]);
  });
});
