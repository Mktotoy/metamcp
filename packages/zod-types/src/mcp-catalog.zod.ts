import { z } from "zod";

// Catalogue de serveurs MCP : entrées du registre officiel, normalisées
// pour le formulaire d'ajout. Lecture seule, aucune écriture.

export const CatalogSearchRequestSchema = z.object({
  search: z.string().max(200).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

// Une valeur à renseigner (en-tête distant ou variable d'environnement locale).
export const CatalogFieldSchema = z.object({
  name: z.string().max(200),
  description: z.string().max(1000).nullable(),
  // Valeur ou modèle donné par le registre, par exemple "Bearer {api_key}".
  value: z.string().max(1000).nullable(),
  required: z.boolean(),
  secret: z.boolean(),
});

export const CatalogRemoteSchema = z.object({
  type: z.enum(["STREAMABLE_HTTP", "SSE"]),
  url: z.string().max(2048),
  headers: z.array(CatalogFieldSchema),
});

// Processus local lancé sur la machine de la gateway (STDIO).
export const CatalogLocalSchema = z.object({
  packageLabel: z.string().max(300),
  command: z.string().max(64),
  args: z.array(z.string().max(500)),
  env: z.array(CatalogFieldSchema),
});

export const CatalogEntrySchema = z.object({
  id: z.string().max(300),
  name: z.string().max(50),
  title: z.string().max(300),
  description: z.string().max(2000),
  version: z.string().max(100),
  websiteUrl: z.string().max(2048).nullable(),
  // Dernière publication dans le registre, null hors registre.
  updatedAt: z.string().max(40).nullable(),
  remote: CatalogRemoteSchema.nullable(),
  local: CatalogLocalSchema.nullable(),
});

export const CatalogSearchResponseSchema = z.discriminatedUnion("success", [
  z.object({
    success: z.literal(true),
    entries: z.array(CatalogEntrySchema),
    nextCursor: z.string().nullable(),
    // Vrai seulement si ALLOW_STDIO_SERVERS=true sur cette gateway.
    stdioAllowed: z.boolean(),
  }),
  z.object({ success: z.literal(false), message: z.string() }),
]);

// Services connus, mis en avant dans le catalogue.
export const CatalogCategoryEnum = z.enum([
  "productivity",
  "sales",
  "finance",
  "development",
  "design",
  "data",
]);
export type CatalogCategory = z.infer<typeof CatalogCategoryEnum>;

export const CatalogFeaturedResponseSchema = z.object({
  services: z.array(
    z.object({
      id: z.string(),
      category: CatalogCategoryEnum,
      entry: CatalogEntrySchema,
    }),
  ),
  // Dernière lecture du registre pour ces services, null si aucune n'a abouti.
  refreshedAt: z.string().nullable(),
  stdioAllowed: z.boolean(),
});

// Icônes en images `data:`, par identifiant. `pending` : d'autres arrivent, à
// redemander dans quelques secondes.
export const ServiceIconsResponseSchema = z.object({
  icons: z.record(z.string(), z.string()),
  pending: z.boolean(),
});
export const CatalogIconsRequestSchema = z.object({
  ids: z.array(z.string().max(300)).max(100),
});
export const McpServerIconsResponseSchema = ServiceIconsResponseSchema.extend({
  // Site choisi par un administrateur, vide pour les autres comptes.
  sites: z.record(z.string(), z.string()),
});
export const SetMcpServerIconSiteRequestSchema = z.object({
  uuid: z.string().uuid(),
  // null : revenir à la recherche automatique.
  site: z
    .url({ protocol: /^https?$/ })
    .max(512)
    .nullable(),
});

export type CatalogFeaturedResponse = z.infer<
  typeof CatalogFeaturedResponseSchema
>;
export type ServiceIconsResponse = z.infer<typeof ServiceIconsResponseSchema>;
export type McpServerIconsResponse = z.infer<
  typeof McpServerIconsResponseSchema
>;

export type CatalogSearchRequest = z.infer<typeof CatalogSearchRequestSchema>;
export type CatalogEntry = z.infer<typeof CatalogEntrySchema>;
export type CatalogField = z.infer<typeof CatalogFieldSchema>;
export type CatalogSearchResponse = z.infer<typeof CatalogSearchResponseSchema>;
