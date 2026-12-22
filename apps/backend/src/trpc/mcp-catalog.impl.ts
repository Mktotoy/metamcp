import type {
  CatalogSearchRequest,
  CatalogSearchResponse,
} from "@repo/zod-types";

import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

import { normalizeRegistryList } from "../lib/mcp-catalog/normalize";
import { fetchRegistryPage } from "../lib/mcp-catalog/registry-client";
import { stdioServersAllowed } from "../lib/metamcp/stdio-policy";

const DEFAULT_LIMIT = 24;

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
      return {
        success: true as const,
        entries: normalizeRegistryList(page.items),
        nextCursor: page.nextCursor,
        stdioAllowed: stdioServersAllowed(),
      };
    } catch (error) {
      logger.warn("mcp catalog: registry unavailable", describeDbError(error));
      return { success: false as const, message: "Registre MCP injoignable." };
    }
  },
};
