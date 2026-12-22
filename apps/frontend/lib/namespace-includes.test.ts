import { describe, expect, it } from "vitest";

import { includableNamespaces, toggleInclude } from "./namespace-includes";

const ns = (name: string, user_id: string | null = null) => ({
  uuid: `id-${name}`,
  name,
  user_id,
});
const names = (list: { name: string }[]) => list.map((entry) => entry.name);

describe("includableNamespaces", () => {
  const all = [ns("work"), ns("all"), ns("google"), ns("mine", "u1")];

  it("leaves out itself, the namespaces above it and private ones when public", () => {
    expect(
      names(includableNamespaces(all, ns("work"), ["id-all"], [])),
    ).toEqual(["google"]);
  });

  it("offers public and same-owner namespaces to a private one", () => {
    expect(
      names(
        includableNamespaces(
          [...all, ns("theirs", "u2")],
          ns("mine2", "u1"),
          [],
          [],
        ),
      ),
    ).toEqual(["all", "google", "mine", "work"]);
  });

  it("keeps an include that is already set", () => {
    expect(
      names(includableNamespaces(all, ns("work"), ["id-all"], ["id-mine"])),
    ).toEqual(["google", "mine"]);
  });
});

describe("toggleInclude", () => {
  it("adds once and removes", () => {
    expect(toggleInclude(["a"], "b", true)).toEqual(["a", "b"]);
    expect(toggleInclude(["a", "b"], "b", true)).toEqual(["a", "b"]);
    expect(toggleInclude(["a", "b"], "a", false)).toEqual(["b"]);
  });
});
