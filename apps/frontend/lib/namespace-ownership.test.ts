/**
 * The namespace forms name the owner they send (TASKLIST METAMCP-NO-PRIVATE-
 * NAMESPACES, revised 2026-12-22). A new namespace offers both choices, private
 * by default, so the administrator's private servers can be mounted in it. A
 * public namespace still refuses a private server (backend ownership-invariant).
 *
 * The forms render client-side React this suite cannot mount (node
 * environment, no DOM), so the decision lives in a pure helper tested here,
 * and the create page's source is pinned.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  namespaceOwnershipChoices,
  NEW_NAMESPACE_OWNERSHIP_CHOICES,
} from "./namespace-ownership";

const FRONTEND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

describe("namespaceOwnershipChoices", () => {
  it("offers only 'everyone' for a public namespace", () => {
    expect(namespaceOwnershipChoices(null)).toEqual(["everyone"]);
  });

  it("offers only 'everyone' when there is no stored owner at all", () => {
    expect(namespaceOwnershipChoices(undefined)).toEqual(["everyone"]);
    expect(namespaceOwnershipChoices("")).toEqual(["everyone"]);
  });

  it("keeps both choices for an owned namespace, so its owner can publish it", () => {
    expect(namespaceOwnershipChoices("user-1")).toEqual([
      "forMyself",
      "everyone",
    ]);
  });
});

describe("a new namespace", () => {
  it("offers 'for myself' first, so private is the default", () => {
    expect(NEW_NAMESPACE_OWNERSHIP_CHOICES).toEqual(["forMyself", "everyone"]);
  });
});

describe("the create form", () => {
  const page = readFileSync(
    path.join(FRONTEND, "app/[locale]/(sidebar)/namespaces/page.tsx"),
    "utf8",
  );

  it("offers both choices and sends the signed-in owner for 'for myself'", () => {
    expect(page).toContain("NEW_NAMESPACE_OWNERSHIP_CHOICES");
    expect(page).toContain("usePrivateOwner");
    expect(page).toContain(
      'user_id: ownership === "everyone" ? null : privateOwner',
    );
  });

  it("states the ownership it applies", () => {
    expect(page).toContain('t("namespaces:ownershipPublicNote")');
    expect(page).toContain('t("namespaces:ownershipPrivateNote")');
  });
});

describe("ownership notes are translated in every shipped locale", () => {
  it.each(["en", "fr", "ko", "zh"])("%s", (locale) => {
    const strings = JSON.parse(
      readFileSync(
        path.join(FRONTEND, "public/locales", locale, "namespaces.json"),
        "utf8",
      ),
    ) as Record<string, unknown>;

    for (const key of [
      "ownershipPublicNote",
      "ownershipPrivateNote",
      "pickerSelectAllVisible",
      "pickerClearVisible",
      "pickerSelectedCount",
    ]) {
      expect(typeof strings[key]).toBe("string");
      expect((strings[key] as string).length).toBeGreaterThan(0);
    }
  });
});
