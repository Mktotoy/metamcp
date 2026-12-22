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

export type CatalogSearchRequest = z.infer<typeof CatalogSearchRequestSchema>;
export type CatalogEntry = z.infer<typeof CatalogEntrySchema>;
export type CatalogField = z.infer<typeof CatalogFieldSchema>;
export type CatalogSearchResponse = z.infer<typeof CatalogSearchResponseSchema>;
