/** The demo answers every read of the real API and refuses every write. */
import { createAppRouter } from "@repo/trpc";
import { describe, expect, it } from "vitest";

import { answerRequest, REFUSED } from "./backend";
import { answers } from "./data";

const nothing = new Proxy({}, { get: () => ({}) });
const procedures = Object.entries(
  createAppRouter({ frontend: nothing } as never)._def.procedures,
) as unknown as [string, { _def: { type: string } }][];

/** Reads no page makes: they serve command-line and agent callers. */
const NOT_IN_THE_PAGES = [
  "apiKeys.operatorCapabilities",
  "apiKeys.removalImpact",
  "apiKeys.validate",
  "audit.list",
  "config.getAllConfigs",
  "endpointPresentation.list",
  "endpoints.removalImpact",
  "mcpServers.removalImpact",
  "namespaces.removalImpact",
];

const call = async (paths: string, input: object = {}) => {
  const url = new URL(`http://demo.test/trpc/${paths}?batch=1`);
  url.searchParams.set("input", JSON.stringify(input));
  return (await answerRequest(new Request(url))).json();
};

describe("demo backend", () => {
  it("has an answer for every read, and only for reads", () => {
    const reads = procedures
      .filter(([, { _def }]) => _def.type === "query")
      .map(([path]) => path.replace("frontend.", ""))
      .filter((path) => !NOT_IN_THE_PAGES.includes(path));
    const answered = Object.entries(answers).flatMap(([router, list]) =>
      Object.keys(list).map((name) => `${router}.${name}`),
    );
    expect(answered.sort()).toEqual(reads.sort());
  });

  it("answers a batch in order, each with its own input", async () => {
    const [list] = await call("frontend.mcpServers.list");
    const { uuid, name } = list.result.data.data[2];
    const [first, second] = await call(
      "frontend.config.getMcpMaxAttempts,frontend.mcpServers.get",
      { 1: { uuid } },
    );
    expect(first.result.data).toBe(3);
    expect(second.result.data.data.name).toBe(name);
  });

  it("refuses a write", async () => {
    const [reply] = await call("frontend.mcpServers.delete");
    expect(reply.error.message).toBe(REFUSED);
  });

  it("names only example hosts, or the local machine", () => {
    const text = JSON.stringify([
      answers.mcpServers!.list!(undefined as never),
      answers.users!.list!(undefined as never),
      answers.apiKeys!.listAll!(undefined as never),
      answers.oauthClients!.list!(undefined as never),
    ]);
    const hosts = [...text.matchAll(/(?:\/\/|@)([a-z0-9.-]+)/g)].map(
      (m) => m[1],
    );
    expect(hosts.length).toBeGreaterThan(0);
    expect(
      hosts.filter(
        (h) => !/(^|\.)example\.com$|^db$|^reader$|^127\.0\.0\.1$/.test(h!),
      ),
    ).toEqual([]);
  });
});
