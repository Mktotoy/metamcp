/** The installed app takes its name from the branding, and only from it. */
import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildIdOf, manifest } from "./install";

const PUBLIC = path.resolve(import.meta.dirname, "../../../frontend/public");

describe("manifest", () => {
  it("is named after the product", () => {
    expect(
      manifest({
        NEXT_PUBLIC_BRANDING_PRODUCT_NAME: "MKT Relay",
        NEXT_PUBLIC_BRANDING_DESCRIPTION: "Relay",
      }),
    ).toMatchObject({
      name: "MKT Relay",
      short_name: "MKT Relay",
      description: "Relay",
    });
  });

  it("names icons that are in public/", () => {
    for (const { src } of manifest({}).icons) {
      expect(existsSync(path.join(PUBLIC, src)), src).toBe(true);
    }
  });
});

describe("buildIdOf", () => {
  it("changes with the assets the page names", () => {
    expect(buildIdOf("/assets/index-a.js")).not.toBe(
      buildIdOf("/assets/index-b.js"),
    );
  });
});
