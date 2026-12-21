import { z } from "zod";

// An OpenAPI (or Swagger 2) document, by URL or pasted (JSON or YAML).
const SpecSourceSchema = z.object({
  specUrl: z.string().max(2048).optional(),
  specText: z.string().max(900_000).optional(),
});

const hasSource = (d: { specUrl?: string; specText?: string }) =>
  !!(d.specUrl?.trim() || d.specText?.trim());

export const PreviewOpenApiRequestSchema = SpecSourceSchema.refine(hasSource, {
  message: "A document URL or a pasted document is required",
});

export const OpenApiOperationSummarySchema = z.object({
  name: z.string(),
  method: z.string(),
  path: z.string(),
  summary: z.string(),
});

export const PreviewOpenApiResponseSchema = z.discriminatedUnion("success", [
  z.object({
    success: z.literal(true),
    title: z.string(),
    baseUrl: z.string().optional(),
    operations: z.array(OpenApiOperationSummarySchema),
  }),
  z.object({ success: z.literal(false), message: z.string() }),
]);

export const OpenApiUpstreamAuthSchema = z.object({
  in: z.enum(["header", "query"]),
  name: z.string().min(1).max(200),
  value: z.string().min(1).max(8192),
});

export const CreateOpenApiServerRequestSchema = SpecSourceSchema.extend({
  name: z
    .string()
    .min(1)
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      "Server name must only contain letters, numbers, underscores, and hyphens",
    )
    .refine(
      (v) => !/_{2,}/.test(v),
      "Server name cannot contain consecutive underscores",
    ),
  description: z.string().max(2000).optional(),
  baseUrl: z.string().url().max(2048),
  operations: z.array(z.string()).min(1).max(300),
  auth: OpenApiUpstreamAuthSchema.optional(),
  privateToMe: z.boolean().optional(),
}).refine(hasSource, {
  message: "A document URL or a pasted document is required",
});
