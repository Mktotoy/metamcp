import type { CatalogEntry, CatalogField } from "@repo/zod-types";
import { describe, expect, it } from "vitest";

import { FEATURED_SERVICES } from "../../backend/src/lib/mcp-catalog/featured";
import en from "../public/locales/en/mcp-servers.json";
import {
  catalogPrefill,
  sameServer,
  setPendingPick,
  takePendingPick,
} from "./mcp-catalog-prefill";

const field = (name: string, over: Partial<CatalogField> = {}) => ({
  name,
  description: null,
  value: null,
  required: false,
  secret: false,
  ...over,
});

const entry: CatalogEntry = {
  id: "io.test/one",
  name: "one",
  title: "One",
  description: "",
  version: "1",
  updatedAt: null,
  websiteUrl: null,
  remote: {
    type: "STREAMABLE_HTTP",
    url: "https://api.test/mcp/{connection_id}",
    headers: [
      field("Authorization", { required: true, value: "Bearer {api_key}" }),
      field("X-Region", { value: "eu" }),
      field("X-Trace", { secret: true }),
    ],
  },
  local: {
    packageLabel: "npm: one",
    command: "npx",
    args: ["-y", "one", "<path>"],
    env: [field("TOKEN", { required: true })],
  },
};

describe("catalogPrefill", () => {
  it("keeps templates to fill and leaves optional headers out", () => {
    const res = catalogPrefill({ kind: "remote", entry });
    expect(res?.values.headers).toBe(
      "Authorization=Bearer {api_key}\nX-Region=eu",
    );
    expect(res?.missing).toEqual(["connection_id", "Authorization"]);
    expect(res?.optional).toEqual(["X-Trace"]);
    expect(res?.values.command).toBe("");
  });

  it("fills a local server and names the arguments still missing", () => {
    const res = catalogPrefill({ kind: "local", entry });
    expect(res?.values).toMatchObject({
      type: "STDIO",
      command: "npx",
      args: "-y one <path>",
      env: "TOKEN=",
      url: "",
    });
    expect(res?.missing).toEqual(["path", "TOKEN"]);
  });

  it("returns nothing when the entry has no such variant", () => {
    expect(
      catalogPrefill({ kind: "local", entry: { ...entry, local: null } }),
    ).toBeNull();
  });
});

describe("catalogue page", () => {
  it("describes every well-known service", () => {
    expect(Object.keys(en.catalog.services).sort()).toEqual(
      FEATURED_SERVICES.map(({ id }) => id).sort(),
    );
  });

  it("hands a choice over once", () => {
    setPendingPick({ kind: "remote", entry });
    expect(takePendingPick()?.entry).toBe(entry);
    expect(takePendingPick()).toBeNull();
  });

  it("recognises a server already added", () => {
    expect(sameServer("https://A.example/mcp/", "https://a.example/mcp")).toBe(
      true,
    );
    expect(
      sameServer("https://a.example/mcp?x=1", "https://a.example/mcp"),
    ).toBe(true);
    expect(sameServer("https://a.example/mcp", "https://b.example/mcp")).toBe(
      false,
    );
    expect(sameServer("not a url", "https://a.example/mcp")).toBe(false);
  });
});
