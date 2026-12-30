import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

import { APP_VERSION } from "./version";

it("shows the version of the latest changelog entry", () => {
  const changelog = readFileSync(
    path.resolve(__dirname, "../../../CHANGELOG.md"),
    "utf8",
  );
  expect(/^## (\S+)/m.exec(changelog)?.[1]).toBe(APP_VERSION);
});
