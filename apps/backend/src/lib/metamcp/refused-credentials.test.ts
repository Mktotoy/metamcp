import { beforeEach, describe, expect, it } from "vitest";

import { refusedCredentials } from "./refused-credentials";

const SERVER = "server-uuid";

beforeEach(() => refusedCredentials.clear(SERVER));

describe("refused credentials", () => {
  it("clears a refused connect when a later connect succeeds", () => {
    refusedCredentials.note(SERVER, "connect");
    expect(refusedCredentials.has(SERVER)).toBe(true);
    refusedCredentials.connected(SERVER);
    expect(refusedCredentials.has(SERVER)).toBe(false);
  });

  it("keeps a refused session through a connect, until the tools are served", () => {
    refusedCredentials.note(SERVER, "session");
    refusedCredentials.connected(SERVER);
    expect(refusedCredentials.has(SERVER)).toBe(true);
    refusedCredentials.clear(SERVER);
    expect(refusedCredentials.has(SERVER)).toBe(false);
  });

  it("says nothing about another server", () => {
    refusedCredentials.note(SERVER, "connect");
    expect(refusedCredentials.has("other-uuid")).toBe(false);
  });
});
