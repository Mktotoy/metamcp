import type { CatalogFeaturedResponse } from "@repo/zod-types";

import { FEATURED_SERVICES, type FeaturedService } from "./featured";
import { normalizeRegistryList, type RegistryListItem } from "./normalize";
import { fetchRegistryServer } from "./registry-client";

const REFRESH_MS = 60 * 60 * 1000;
const MAX_PARALLEL = 8;

type Service = CatalogFeaturedResponse["services"][number];

interface Snapshot {
  services: Service[];
  refreshedAt: string | null;
  /** The registry's own records, for the icons they name. */
  items: ReadonlyMap<string, RegistryListItem>;
}

function toService(
  service: FeaturedService,
  item: RegistryListItem | undefined,
): Service {
  const { id, title, category, websiteUrl, url, type } = service;
  const published = item && normalizeRegistryList([item])[0];
  return {
    id,
    category,
    entry: {
      id: service.registryName ?? id,
      // A readable name for the form, where the registry's is often "mcp".
      name: id,
      title,
      description: published?.description ?? "",
      version: published?.version ?? "",
      websiteUrl,
      updatedAt: published?.updatedAt ?? null,
      remote: published?.remote ?? {
        type: type ?? "STREAMABLE_HTTP",
        url,
        headers: [],
      },
      local: published?.local ?? null,
    },
  };
}

let snapshot: Snapshot | null = null;
let startedAt = 0;
let refreshing: Promise<Snapshot> | null = null;

async function refresh(): Promise<Snapshot> {
  const items = new Map(snapshot?.items);
  const names = FEATURED_SERVICES.flatMap((s) => s.registryName ?? []);
  let answered = 0;
  await Promise.all(
    Array.from({ length: MAX_PARALLEL }, async () => {
      for (let name = names.pop(); name; name = names.pop()) {
        try {
          items.set(name, await fetchRegistryServer(name));
          answered += 1;
        } catch {
          // Keep what was known of this one, or what featured.ts says.
        }
      }
    }),
  );
  snapshot = {
    services: FEATURED_SERVICES.map((service) =>
      toService(service, items.get(service.registryName ?? "")),
    ),
    refreshedAt: answered
      ? new Date().toISOString()
      : (snapshot?.refreshedAt ?? null),
    items,
  };
  return snapshot;
}

/**
 * The well-known services as their vendors publish them now. Read again from
 * the registry once an hour while the page is used: the first visit waits for
 * it, a later one gets the previous answer at once.
 */
export async function featuredServices(): Promise<Snapshot> {
  if (!refreshing && Date.now() - startedAt >= REFRESH_MS) {
    startedAt = Date.now();
    refreshing = refresh().finally(() => {
      refreshing = null;
    });
  }
  return snapshot ?? (await (refreshing ?? refresh()));
}

export function clearFeaturedForTests(): void {
  snapshot = null;
  startedAt = 0;
}
