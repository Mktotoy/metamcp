import type {
  CatalogEntry,
  CatalogFeaturedResponse,
  CatalogSearchRequest,
  CatalogSearchResponse,
  ServiceIconsResponse,
} from "@repo/zod-types";

import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

import { featuredServices } from "../lib/mcp-catalog/featured-entries";
import {
  normalizeRegistryList,
  registryIcon,
  type RegistryListItem,
} from "../lib/mcp-catalog/normalize";
import { fetchRegistryPage } from "../lib/mcp-catalog/registry-client";
import { stdioServersAllowed } from "../lib/metamcp/stdio-policy";
import type { IconSource } from "../lib/service-icons/fetch-icon";
import { iconCache } from "../lib/service-icons/icon-cache";
import { catalogIconSources } from "../lib/service-icons/icon-sources";

const DEFAULT_LIMIT = 24;
const MAX_KNOWN = 2000;

// Où chercher l'icône des entrées déjà montrées. Le navigateur ne donne qu'un
// identifiant : il ne peut pas faire lire une adresse de son choix.
const known = new Map<string, readonly IconSource[]>();

function remember(entry: CatalogEntry, item?: RegistryListItem): void {
  known.delete(entry.id);
  known.set(
    entry.id,
    catalogIconSources(entry, item ? registryIcon(item) : null),
  );
  if (known.size > MAX_KNOWN) {
    const [oldest] = known.keys();
    if (oldest !== undefined) known.delete(oldest);
  }
}

// Lecture seule : aucune écriture en base, aucun serveur créé ici. Le choix
// et la création passent par le formulaire d'ajout existant.
export const mcpCatalogImplementations = {
  search: async (
    input: CatalogSearchRequest,
  ): Promise<CatalogSearchResponse> => {
    try {
      const page = await fetchRegistryPage({
        search: input.search?.trim() || undefined,
        cursor: input.cursor || undefined,
        limit: input.limit ?? DEFAULT_LIMIT,
      });
      const entries = normalizeRegistryList(page.items);
      const items = new Map(page.items.map((item) => [item.server.name, item]));
      for (const entry of entries) remember(entry, items.get(entry.id));
      return {
        success: true as const,
        entries,
        nextCursor: page.nextCursor,
        stdioAllowed: stdioServersAllowed(),
      };
    } catch (error) {
      logger.warn("mcp catalog: registry unavailable", describeDbError(error));
      return { success: false as const, message: "Registre MCP injoignable." };
    }
  },

  featured: async (): Promise<CatalogFeaturedResponse> => {
    const { services, refreshedAt, items } = await featuredServices();
    for (const { entry } of services) remember(entry, items.get(entry.id));
    return { services, refreshedAt, stdioAllowed: stdioServersAllowed() };
  },

  icons: async ({ ids }: { ids: string[] }): Promise<ServiceIconsResponse> =>
    iconCache.read(
      new Map(
        ids.flatMap((id) => {
          const sources = known.get(id);
          return sources ? [[id, sources] as const] : [];
        }),
      ),
    ),
};
