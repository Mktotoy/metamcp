import {
  type CatalogSearchRequest,
  CatalogSearchRequestSchema,
  type CatalogSearchResponse,
  CatalogSearchResponseSchema,
} from "@repo/zod-types";

import { protectedProcedure, router } from "../../trpc";

// Catalogue de serveurs MCP (registre officiel). Lecture seule, donc ouverte
// à tout membre comme la liste des serveurs ; aucune écriture ici.
export const createMcpCatalogRouter = (implementations: {
  search: (input: CatalogSearchRequest) => Promise<CatalogSearchResponse>;
}) => {
  return router({
    search: protectedProcedure
      .input(CatalogSearchRequestSchema)
      .output(CatalogSearchResponseSchema)
      .query(async ({ input }) => {
        return await implementations.search(input);
      }),
  });
};
