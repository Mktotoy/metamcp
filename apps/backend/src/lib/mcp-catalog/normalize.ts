import type { CatalogEntry, CatalogField } from "@repo/zod-types";

// Forme utile du registre officiel MCP (https://registry.modelcontextprotocol.io).
// Seuls les champs lus ici sont typés ; le reste est ignoré.
export interface RegistryKeyValue {
  name: string;
  description?: string;
  isRequired?: boolean;
  isSecret?: boolean;
  value?: string;
  default?: string;
}

export interface RegistryArgument {
  type?: string;
  name?: string;
  value?: string;
  default?: string;
  valueHint?: string;
  isRequired?: boolean;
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
  packageArguments?: RegistryArgument[];
  transport?: { type?: string };
  environmentVariables?: RegistryKeyValue[];
}

export interface RegistryServer {
  name: string;
  title?: string;
  description?: string;
  version?: string;
  websiteUrl?: string;
  icons?: { src?: string; sizes?: string[] }[];
  remotes?: RegistryRemote[];
  packages?: RegistryPackage[];
}

export interface RegistryListItem {
  server: RegistryServer;
  _meta?: Record<string, unknown>;
}

const OFFICIAL_META_KEY = "io.modelcontextprotocol.registry/official";
const MAX_DESCRIPTION = 2000;
const MAX_FIELD_TEXT = 1000;

// Texte optionnel du registre, borné : une entrée trop longue ne doit pas
// faire rejeter toute la page par le schéma de sortie.
const clip = (text: string | undefined): string | null =>
  text ? text.slice(0, MAX_FIELD_TEXT) : null;

// Icône annoncée par l'éditeur, en https. Lue par la passerelle, jamais par le
// navigateur.
export function registryIcon(item: RegistryListItem): string | null {
  const icons = Array.isArray(item.server.icons) ? item.server.icons : [];
  return icons.find((icon) => icon.src?.startsWith("https://"))?.src ?? null;
}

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
    description: clip(kv.description),
    value: clip(kv.value ?? kv.default),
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

// Arguments attendus par le paquet. Une valeur obligatoire absente devient un
// repère "<nom>" que le formulaire signale comme à remplir.
function packageArgs(pkg: RegistryPackage): string[] {
  return (pkg.packageArguments ?? []).flatMap((arg) => {
    const given = arg.value ?? arg.default;
    if (given === undefined && !arg.isRequired) return [];
    if (arg.type === "named") {
      if (!arg.name) return [];
      if (given !== undefined) return [arg.name, given];
      return arg.valueHint ? [arg.name, `<${arg.valueHint}>`] : [arg.name];
    }
    return [given ?? `<${arg.valueHint || arg.name || "value"}>`];
  });
}

// Paquets lancés comme processus local : npm et pypi, les seuls lanceurs
// présents dans l'image de la gateway (pas de docker, donc pas d'oci). Le
// lanceur est fixé ici et jamais repris du registre, contenu par des tiers.
function commandFor(
  pkg: RegistryPackage,
): { command: string; args: string[] } | null {
  const { version } = pkg;
  const extra = packageArgs(pkg);
  switch (pkg.registryType) {
    case "npm":
      return {
        command: "npx",
        args: [
          "-y",
          version ? `${pkg.identifier}@${version}` : pkg.identifier,
          ...extra,
        ],
      };
    case "pypi":
      return {
        command: "uvx",
        args: [
          version ? `${pkg.identifier}==${version}` : pkg.identifier,
          ...extra,
        ],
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
      updatedAt:
        (item._meta?.[OFFICIAL_META_KEY] as { updatedAt?: string } | undefined)
          ?.updatedAt ?? null,
      remote,
      local,
    });
  }
  return entries;
}
