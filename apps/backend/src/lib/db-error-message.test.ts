import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";

import { ClientSafeError, clientSafeMessage } from "./client-safe-error";
import { dbErrorMessage } from "./db-error-message";

const SECRET = "hunter2";
const refused = (fields: Record<string, unknown>) =>
  new DrizzleQueryError(
    `insert ${SECRET}`,
    [SECRET],
    Object.assign(new Error(`row (${SECRET})`), { detail: SECRET, ...fields }),
  );

describe("dbErrorMessage", () => {
  it("names the rule a known constraint stands for", () => {
    const error = refused({
      code: "23514",
      constraint: "namespaces_name_regex_check",
    });
    expect(dbErrorMessage(error)).toMatch(/unaccented letters/);
  });

  it.each([
    ["23505", /already exists/],
    ["23503", /no longer exists/],
    ["23514", /not accepted/],
    ["40P01", /same time/],
    ["ECONNREFUSED", /cannot be reached/],
  ])("explains %s without quoting the row", (code, expected) => {
    const message = dbErrorMessage(refused({ code, constraint: "other" }));
    expect(message).toMatch(expected);
    expect(message).not.toContain(SECRET);
  });

  it("does not blame the database for another host's network failure", () => {
    const error = Object.assign(new Error("x"), { code: "ECONNREFUSED" });
    expect(dbErrorMessage(error)).toBeUndefined();
  });

  it("knows nothing about any other value", () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error(SECRET);
        },
      },
    );
    for (const value of [
      undefined,
      null,
      "23505",
      new Error(SECRET),
      refused({ code: "XX000" }),
      refused({ code: "constructor" }),
      hostile,
    ]) {
      expect(dbErrorMessage(value)).toBeUndefined();
    }
  });
});

describe("clientSafeMessage", () => {
  it("prefers the gateway's own message, then the known failure, then the fallback", () => {
    expect(clientSafeMessage(new ClientSafeError("mine"), "no")).toBe("mine");
    expect(clientSafeMessage(refused({ code: "23505" }), "no")).toMatch(
      /already exists/,
    );
    expect(clientSafeMessage(refused({ code: "XX000" }), "no")).toBe("no");
  });
});
