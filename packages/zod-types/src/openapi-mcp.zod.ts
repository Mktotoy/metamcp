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
  // Rough context cost of the tool definition for a model.
  tokens: z.number(),
});

const OpenApiAuthKindSchema = z.enum(["bearer", "basic", "header", "query"]);

export const PreviewOpenApiResponseSchema = z.discriminatedUnion("success", [
  z.object({
    success: z.literal(true),
    title: z.string(),
    baseUrl: z.string().optional(),
    // The credential the document asks for, to prefill the form.
    auth: z
      .object({ kind: OpenApiAuthKindSchema, name: z.string().optional() })
      .optional(),
    operations: z.array(OpenApiOperationSummarySchema),
  }),
  z.object({ success: z.literal(false), message: z.string() }),
]);

// `value` is the token (bearer), `user:password` (basic) or the key itself.
export const OpenApiUpstreamAuthSchema = z
  .object({
    kind: OpenApiAuthKindSchema,
    name: z.string().trim().max(200).optional(),
    value: z.string().trim().min(1).max(8192),
  })
  .refine(
    (a) =>
      a.kind === "header"
        ? /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(a.name ?? "")
        : a.kind !== "query" || !!a.name,
    { message: "A valid header or parameter name is required", path: ["name"] },
  );

const isPlainHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      /^https?:$/.test(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
};

const OpenApiBaseUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(isPlainHttpUrl, {
    message:
      "The base URL must be http(s), without credentials, query or fragment",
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
  baseUrl: OpenApiBaseUrlSchema,
  operations: z.array(z.string()).min(1).max(300),
  auth: OpenApiUpstreamAuthSchema.optional(),
  privateToMe: z.boolean().optional(),
}).refine(hasSource, {
  message: "A document URL or a pasted document is required",
});

export const GetOpenApiServerRequestSchema = z.object({
  uuid: z.string().uuid(),
});

// What the edit form needs. The credential itself is never returned.
export const GetOpenApiServerResponseSchema = z.discriminatedUnion("success", [
  z.object({
    success: z.literal(true),
    baseUrl: z.string(),
    specUrl: z.string().optional(),
    auth: z
      .object({ kind: OpenApiAuthKindSchema, name: z.string() })
      .optional(),
    operations: z.array(OpenApiOperationSummarySchema),
  }),
  z.object({ success: z.literal(false), message: z.string() }),
]);

// With a document, `operations` picks from it; without one, it narrows the
// operations the server already has. `auth` omitted keeps the stored
// credential, null removes it.
export const UpdateOpenApiServerRequestSchema = SpecSourceSchema.extend({
  uuid: z.string().uuid(),
  baseUrl: OpenApiBaseUrlSchema,
  operations: z.array(z.string()).min(1).max(300),
  auth: OpenApiUpstreamAuthSchema.nullable().optional(),
});
