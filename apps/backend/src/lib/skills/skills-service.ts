import {
  createMcpHandler,
  type McpHttpHandler,
  McpServer,
} from "@modelcontextprotocol/server";
import {
  type SkillCatalog,
  SkillsExtension,
  type SkillWarning,
} from "@modelcontextprotocol/server/ext/skills";
import { nodeSkillFiles } from "@modelcontextprotocol/server/ext/skills/node";

import logger from "@/utils/logger";

import { MCP_REQUEST_BODY_LIMIT_BYTES } from "../metamcp/mcp-request-body-limit";
import { resolveSkillsDirectory } from "./skills-root";

/**
 * Skills of one endpoint, served with the official 2.x SDK. The gateway's other
 * routes stay on SDK 1.x: skills need MCP revision 2026-07-28, which 1.x does
 * not speak, and nothing here is shared with them.
 *
 * NAMING. URIs are `skill://<endpoint>/<skill>/SKILL.md`, so two endpoints with
 * a skill of the same name never publish the same URI.
 *
 * FRESHNESS. A folder is read again at most once per `REFRESH_MS`, on a
 * request. Between two reads, a file edited on disk no longer matches its
 * published digest and the SDK refuses to serve it.
 */
export const REFRESH_MS = 30_000;
/** Open `subscriptions/listen` streams per endpoint. */
const MAX_SUBSCRIPTIONS = 32;

export interface ServedSkills {
  handler: McpHttpHandler;
  names: string[];
  problems: string[];
}

interface Entry extends ServedSkills {
  catalog: SkillCatalog;
  loadedAt: number;
}

/** By endpoint uuid. `key` is what the entry was loaded for. */
const entries = new Map<string, { key: string; loading: Promise<Entry> }>();

const skillName = (uri: string) => uri.split("/").at(-2) ?? uri;
const describe = ({ path, message }: SkillWarning) => `${path}: ${message}`;

async function load(endpointName: string, directory: string): Promise<Entry> {
  let problems: string[] = [];
  const catalog = await SkillsExtension.load(nodeSkillFiles(directory), {
    prefix: endpointName,
    onWarning: (warning) => {
      problems.push(describe(warning));
    },
  });
  const handler = createMcpHandler(
    () => {
      const server = new McpServer({
        name: "metamcp-skills",
        version: "1.0.0",
      });
      catalog.attach(server);
      return server;
    },
    {
      maxRequestBodySize: MCP_REQUEST_BODY_LIMIT_BYTES,
      maxSubscriptions: MAX_SUBSCRIPTIONS,
      onerror: (error) =>
        logger.warn(`Skills of ${endpointName}: ${error.message}`),
    },
  );
  return {
    catalog,
    handler,
    loadedAt: Date.now(),
    get names() {
      return catalog.entries.map((entry) => skillName(entry.uri));
    },
    get problems() {
      return problems;
    },
    set problems(next) {
      problems = next;
    },
  };
}

async function refresh(entry: Entry): Promise<Entry> {
  // Set first, so requests arriving during the read do not start another.
  entry.loadedAt = Date.now();
  const previous = entry.problems;
  entry.problems = [];
  try {
    const changes = await entry.catalog.reload();
    if (changes.listChanged) entry.handler.notify.resourcesChanged();
  } catch (error) {
    entry.problems = previous;
    throw error;
  }
  return entry;
}

/**
 * The skills `directory` serves on this endpoint, loaded or refreshed as
 * needed. Throws `SkillsDirectoryError` when the folder cannot be served.
 */
export async function servedSkills(
  endpoint: { uuid: string; name: string },
  directory: string,
  { fresh = false }: { fresh?: boolean } = {},
): Promise<ServedSkills> {
  const resolved = await resolveSkillsDirectory(directory);
  // No await between the lookup and the `set`, so concurrent first requests
  // share one load.
  const key = `${endpoint.name}\n${resolved}`;
  const current = entries.get(endpoint.uuid);
  if (current?.key === key) {
    const entry = await current.loading;
    const stale = Date.now() - entry.loadedAt >= REFRESH_MS;
    return fresh || stale ? refresh(entry) : entry;
  }
  void forgetSkills(endpoint.uuid);
  const loading = load(endpoint.name, resolved);
  entries.set(endpoint.uuid, { key, loading });
  loading.catch(() => {
    if (entries.get(endpoint.uuid)?.loading === loading) {
      entries.delete(endpoint.uuid);
    }
  });
  return loading;
}

/** Close an endpoint's open streams and drop what was read of its folder. */
export async function forgetSkills(endpointUuid: string): Promise<void> {
  const current = entries.get(endpointUuid);
  entries.delete(endpointUuid);
  await current?.loading
    .then(({ handler }) => handler.close())
    .catch(() => undefined);
}
