import { describe, expect, it } from "vitest";

import { healthRank, type ServerHealth, serverHealth } from "./server-health";

const NONE = new Set<string>();
const failure = { at: "2026-12-25T10:00:00.000Z", reason: null };

describe("serverHealth", () => {
  it("is ok when nothing is reported", () => {
    expect(serverHealth({ uuid: "a" }, NONE)).toBe("ok");
    expect(serverHealth({ uuid: "a", error_status: "NONE" }, NONE)).toBe("ok");
  });

  it("is an error for a server in error or unreachable", () => {
    expect(serverHealth({ uuid: "a", error_status: "ERROR" }, NONE)).toBe(
      "error",
    );
    expect(
      serverHealth({ uuid: "a", last_connect_failure: failure }, NONE),
    ).toBe("error");
  });

  it("asks to reconnect when the credentials are refused, even though the connect failed too", () => {
    expect(
      serverHealth(
        { uuid: "a", last_connect_failure: failure, credentials_refused: true },
        NONE,
      ),
    ).toBe("reconnect");
    expect(serverHealth({ uuid: "a" }, new Set(["a"]))).toBe("reconnect");
  });

  it("is aside whatever else is known of the server", () => {
    expect(
      serverHealth(
        {
          uuid: "a",
          set_aside_at: failure.at,
          error_status: "ERROR",
          last_connect_failure: failure,
          credentials_refused: true,
        },
        new Set(["a"]),
      ),
    ).toBe("aside");
  });
});

describe("healthRank", () => {
  it("puts what needs attention before the healthy servers", () => {
    const states: ServerHealth[] = ["aside", "ok", "error", "reconnect"];
    const sorted = states.sort((a, b) => healthRank(a) - healthRank(b));
    expect(sorted).toEqual(["reconnect", "error", "ok", "aside"]);
  });
});
