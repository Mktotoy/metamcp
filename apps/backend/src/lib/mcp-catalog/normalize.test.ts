import { describe, expect, it } from "vitest";

import { normalizeRegistryList, slugFromRegistryName } from "./normalize";

const OFFICIAL = "io.modelcontextprotocol.registry/official";

describe("slugFromRegistryName", () => {
  it("keeps the last segment and makes it a valid server name", () => {
    expect(slugFromRegistryName("io.github.acme/my_server.v2")).toBe(
      "my-server-v2",
    );
    expect(slugFromRegistryName("ac.colleague/meeting-polls")).toBe(
      "meeting-polls",
    );
  });

  it("falls back when nothing usable is left", () => {
    expect(slugFromRegistryName("io.x/___")).toBe("mcp-server");
  });
});

describe("normalizeRegistryList", () => {
  it("keeps remote streamable-http and sse endpoints with their header fields", () => {
    const [entry] = normalizeRegistryList([
      {
        server: {
          name: "io.github.acme/remote",
          title: "Remote",
          description: "A remote one",
          version: "1.0.0",
          remotes: [
            {
              type: "sse",
              url: "https://example.test/sse",
              headers: [
                { name: "X-Api-Key", isRequired: true, isSecret: true },
              ],
            },
          ],
        },
      },
    ]);
    expect(entry?.name).toBe("remote");
    expect(entry?.remote).toEqual({
      type: "SSE",
      url: "https://example.test/sse",
      headers: [
        {
          name: "X-Api-Key",
          description: null,
          value: null,
          required: true,
          secret: true,
        },
      ],
    });
    expect(entry?.local).toBeNull();
  });

  it("pins npm and pypi versions and only takes stdio packages", () => {
    const [npm, py] = normalizeRegistryList([
      {
        server: {
          name: "io.github.acme/npm-one",
          packages: [
            {
              registryType: "npm",
              identifier: "@acme/npm-one",
              version: "2.1.0",
              transport: { type: "stdio" },
              environmentVariables: [{ name: "TOKEN", isSecret: true }],
            },
          ],
        },
      },
      {
        server: {
          name: "io.github.acme/py-one",
          packages: [
            {
              registryType: "pypi",
              identifier: "py-one",
              version: "0.3",
              transport: { type: "stdio" },
            },
            {
              registryType: "npm",
              identifier: "http-only",
              transport: { type: "streamable-http" },
            },
          ],
        },
      },
    ]);
    expect(npm?.local).toEqual({
      packageLabel: "npm: @acme/npm-one@2.1.0",
      command: "npx",
      args: ["-y", "@acme/npm-one@2.1.0"],
      env: [
        {
          name: "TOKEN",
          description: null,
          value: null,
          required: false,
          secret: true,
        },
      ],
    });
    expect(py?.local?.command).toBe("uvx");
    expect(py?.local?.args).toEqual(["py-one==0.3"]);
  });

  it("adds package arguments, ignores the launcher named by the registry, and drops oci", () => {
    const stdio = { type: "stdio" };
    const entries = normalizeRegistryList([
      {
        server: {
          name: "io.github.acme/args",
          packages: [
            { registryType: "oci", identifier: "acme/img", transport: stdio },
            {
              registryType: "npm",
              identifier: "acme",
              transport: stdio,
              ...{ runtimeHint: "bash" },
              packageArguments: [
                { type: "positional", value: "start" },
                {
                  type: "named",
                  name: "--root",
                  valueHint: "path",
                  isRequired: true,
                },
                { type: "named", name: "--verbose" },
              ],
            },
          ],
        },
      },
      {
        server: {
          name: "io.github.acme/oci-only",
          packages: [
            { registryType: "oci", identifier: "acme/img", transport: stdio },
          ],
        },
      },
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.local).toMatchObject({
      command: "npx",
      args: ["-y", "acme", "start", "--root", "<path>"],
    });
  });

  it("drops deprecated or deleted entries and entries with nothing usable", () => {
    const entries = normalizeRegistryList([
      {
        server: {
          name: "io.github.acme/old",
          remotes: [{ type: "sse", url: "https://x.test" }],
        },
        _meta: { [OFFICIAL]: { status: "deprecated" } },
      },
      {
        server: {
          name: "io.github.acme/unsupported",
          packages: [
            {
              registryType: "mcpb",
              identifier: "a",
              transport: { type: "stdio" },
            },
          ],
        },
      },
      {
        server: {
          name: "io.github.acme/live",
          remotes: [{ type: "streamable-http", url: "https://live.test/mcp" }],
        },
        _meta: { [OFFICIAL]: { status: "active" } },
      },
    ]);
    expect(entries.map((e) => e.id)).toEqual(["io.github.acme/live"]);
    expect(entries[0]?.remote?.type).toBe("STREAMABLE_HTTP");
  });
});
