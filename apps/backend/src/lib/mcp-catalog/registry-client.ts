import type { RegistryListItem } from "./normalize";

// Registre officiel MCP, lecture publique et sans clé. Surchargeable par
// MCP_REGISTRY_URL (miroir interne ou test).
const DEFAULT_REGISTRY_URL = "https://registry.modelcontextprotocol.io";
const TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_KEYS = 200;
const MIN_SEARCH = 3;

export interface RegistryPage {
  items: RegistryListItem[];
  nextCursor: string | null;
}

export interface RegistryQuery {
  search?: string;
  cursor?: string;
  limit: number;
}

interface CacheEntry {
  at: number;
  page: RegistryPage;
}

const cache = new Map<string, CacheEntry>();

function registryBase(): string {
  return (process.env.MCP_REGISTRY_URL || DEFAULT_REGISTRY_URL).replace(
    /\/+$/,
    "",
  );
}

function cacheKey(q: RegistryQuery): string {
  return JSON.stringify([q.search ?? "", q.cursor ?? "", q.limit]);
}

// Cache mémoire borné : une entrée expire après 10 minutes, et la plus
// ancienne part quand le cache est plein.
function remember(key: string, page: RegistryPage): void {
  if (cache.size >= CACHE_MAX_KEYS && !cache.has(key)) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), page });
}

async function getJson(url: URL): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`registre MCP indisponible (HTTP ${res.status})`);
  }
  return await res.json();
}

/** La dernière version publiée d'un serveur, par son nom complet. */
export async function fetchRegistryServer(
  name: string,
): Promise<RegistryListItem> {
  return (await getJson(
    new URL(
      `/v0/servers/${encodeURIComponent(name)}/versions/latest`,
      registryBase(),
    ),
  )) as RegistryListItem;
}

export async function fetchRegistryPage(
  q: RegistryQuery,
): Promise<RegistryPage> {
  // Le registre refuse (422) une recherche plus courte : la page par défaut
  // reste affichée pendant la frappe.
  const term = q.search?.trim() ?? "";
  const search = term.length >= MIN_SEARCH ? term : "";
  const key = cacheKey({ ...q, search });
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.page;

  const url = new URL("/v0/servers", registryBase());
  url.searchParams.set("limit", String(q.limit));
  // Sans ce filtre, le registre rend chaque version publiée comme une entrée.
  url.searchParams.set("version", "latest");
  if (search) url.searchParams.set("search", search);
  if (q.cursor) url.searchParams.set("cursor", q.cursor);

  const body = (await getJson(url)) as {
    servers?: RegistryListItem[];
    metadata?: { nextCursor?: string };
  };
  const page: RegistryPage = {
    items: Array.isArray(body.servers) ? body.servers : [],
    nextCursor: body.metadata?.nextCursor ?? null,
  };
  remember(key, page);
  return page;
}

// Pour les tests : vide le cache entre deux cas.
export function clearRegistryCacheForTests(): void {
  cache.clear();
}
