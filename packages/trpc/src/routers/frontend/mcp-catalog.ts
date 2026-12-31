import {
  type CatalogFeaturedResponse,
  CatalogFeaturedResponseSchema,
  CatalogIconsRequestSchema,
  type CatalogSearchRequest,
  CatalogSearchRequestSchema,
  type CatalogSearchResponse,
  CatalogSearchResponseSchema,
  type ServiceIconsResponse,
  ServiceIconsResponseSchema,
} from "@repo/zod-types";

import { protectedProcedure, router } from "../../trpc";

// Catalogue de serveurs MCP (registre officiel). Lecture seule, donc ouverte
// à tout membre comme la liste des serveurs ; aucune écriture ici.
export const createMcpCatalogRouter = (implementations: {
  search: (input: CatalogSearchRequest) => Promise<CatalogSearchResponse>;
  featured: () => Promise<CatalogFeaturedResponse>;
  icons: (input: { ids: string[] }) => Promise<ServiceIconsResponse>;
}) => {
  return router({
    search: protectedProcedure
      .input(CatalogSearchRequestSchema)
      .output(CatalogSearchResponseSchema)
      .query(async ({ input }) => {
        return await implementations.search(input);
      }),
    featured: protectedProcedure
      .output(CatalogFeaturedResponseSchema)
      .query(async () => await implementations.featured()),
    // Des identifiants du catalogue, jamais une adresse : la passerelle ne va
    // chercher que ce que le catalogue désigne.
    icons: protectedProcedure
      .input(CatalogIconsRequestSchema)
      .output(ServiceIconsResponseSchema)
      .query(async ({ input }) => await implementations.icons(input)),
  });
};
