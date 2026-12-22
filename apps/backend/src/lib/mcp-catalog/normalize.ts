import type { CatalogEntry, CatalogField } from "@repo/zod-types";

// Forme utile du registre officiel MCP (https://registry.modelcontextprotocol.io).
// Seuls les champs lus ici sont typés ; le reste est ignoré.
export interface RegistryKeyValue {
  name: string;
  description?: string;
  isRequired?: boolean;
  isSecret?: boolean;
}

export interface RegistryRemote {
  type: string;
  url: string;
  headers?: RegistryKeyValue[];
}

export interface RegistryPackage {
  registryType: string;
  identifier: string;
  version?: string;
  runtimeHint?: string;
  transport?: { type?: string };
  environmentVariables?: RegistryKeyValue[];
}

export interface RegistryServer {
  name: string;
  title?: string;
  description?: string;
  version?: string;
  websiteUrl?: string;
  remotes?: RegistryRemote[];
  packages?: RegistryPackage[];
}

export interface RegistryListItem {
  server: RegistryServer;
  _meta?: Record<string, unknown>;
}

const OFFICIAL_META_KEY = "io.modelcontextprotocol.registry/official";
const MAX_DESCRIPTION = 2000;

// Un serveur retiré ou déprécié n'est pas proposé. Sans métadonnée officielle
// (entrée hors registre officiel), on le garde.
function isActive(item: RegistryListItem): boolean {
  const official = item._meta?.[OFFICIAL_META_KEY] as
    | { status?: string }
    | undefined;
  return !official?.status || official.status === "active";
}

// Nom court compatible avec la validation des serveurs (lettres, chiffres,
// tirets, underscores simples) : dernier segment de "io.github.user/nom".
export function slugFromRegistryName(name: string): string {
  const last = name.split("/").pop() ?? name;
  const slug = last
    .replace(/[^a-zA-Z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
  return slug || "mcp-server";
}

function toField(kv: RegistryKeyValue): CatalogField {
  return {
    name: kv.name,
    description: kv.description ?? null,
    required: kv.isRequired === true,
    secret: kv.isSecret === true,
  };
}

function toRemote(server: RegistryServer): CatalogEntry["remote"] {
  const remote = server.remotes?.find(
    (r) => r.type === "streamable-http" || r.type === "sse",
  );
  if (!remote) return null;
  return {
    type: remote.type === "sse" ? "SSE" : "STREAMABLE_HTTP",
    url: remote.url,
    headers: (remote.headers ?? []).map(toField),
  };
}

// Paquets lancés comme processus local. Seuls npm, pypi et oci sont pris en
// charge ; un paquet en transport stdio est requis.
function commandFor(
  pkg: RegistryPackage,
): { command: string; args: string[] } | null {
  const version = pkg.version ? pkg.version : "";
  switch (pkg.registryType) {
    case "npm":
      return {
        command: pkg.runtimeHint || "npx",
        args: ["-y", version ? `${pkg.identifier}@${version}` : pkg.identifier],
      };
    case "pypi":
      return {
        command: pkg.runtimeHint || "uvx",
        args: [version ? `${pkg.identifier}==${version}` : pkg.identifier],
      };
    case "oci":
      return {
        command: pkg.runtimeHint || "docker",
        args: ["run", "-i", "--rm", pkg.identifier],
      };
    default:
      return null;
  }
}

function toLocal(server: RegistryServer): CatalogEntry["local"] {
  for (const pkg of server.packages ?? []) {
    if (pkg.transport?.type !== "stdio") continue;
    const cmd = commandFor(pkg);
    if (!cmd) continue;
    return {
      packageLabel: `${pkg.registryType}: ${pkg.identifier}${pkg.version ? `@${pkg.version}` : ""}`,
      command: cmd.command,
      args: cmd.args,
      env: (pkg.environmentVariables ?? []).map(toField),
    };
  }
  return null;
}

// Transforme une page brute du registre en entrées du catalogue. Une entrée
// sans distant ni local utilisable est écartée.
export function normalizeRegistryList(
  items: RegistryListItem[],
): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  for (const item of items) {
    if (!isActive(item)) continue;
    const server = item.server;
    const remote = toRemote(server);
    const local = toLocal(server);
    if (!remote && !local) continue;
    entries.push({
      id: server.name,
      name: slugFromRegistryName(server.name),
      title: server.title || server.name,
      description: (server.description ?? "").slice(0, MAX_DESCRIPTION),
      version: server.version ?? "",
      websiteUrl: server.websiteUrl ?? null,
      remote,
      local,
    });
  }
  return entries;
}
