import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

import { APP_VERSION } from "./version";

const read = (name: string) =>
  readFileSync(path.resolve(__dirname, "../../..", name), "utf8");

it("is the version of the latest changelog entry and of package.json", () => {
  expect(/^## (\S+)/m.exec(read("CHANGELOG.md"))?.[1]).toBe(APP_VERSION);
  expect(JSON.parse(read("package.json")).version).toBe(APP_VERSION);
});
