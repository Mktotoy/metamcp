import { z } from "zod";

import {
  McpServerErrorStatusEnum,
  McpServerSchema,
  McpServerStatusEnum,
} from "./mcp-servers.zod";
import { ToolAnnotationsSchema, ToolSchema, ToolStatusEnum } from "./tools.zod";

/**
 * How a namespace treats a tool that has NO namespace_tool_mappings row
 * (migration 0040). `allow_all` serves it (the original behaviour and the
 * default); `allowlist` hides it, so only tools with an ACTIVE row are listed
 * or callable. Set only through the admin-gated `namespaces.setToolPolicy`.
 */
export const NAMESPACE_TOOL_POLICIES = ["allow_all", "allowlist"] as const;
export const NamespaceToolPolicyEnum = z.enum(NAMESPACE_TOOL_POLICIES);
export type NamespaceToolPolicy = z.infer<typeof NamespaceToolPolicyEnum>;

// Namespace schema definitions
// The characters the namespaces_name_regex_check constraint accepts.
export const NamespaceNameSchema = z
  .string()
  .min(1, "validation:namespaceName.required")
  .regex(/^[a-zA-Z0-9_-]+$/, "validation:namespaceName.invalidCharacters");

export const createNamespaceFormSchema = z.object({
  name: NamespaceNameSchema,
  description: z.string().optional(),
  mcpServerUuids: z.array(z.string()).optional(),
  user_id: z.string().nullable().optional(),
});

export type CreateNamespaceFormData = z.infer<typeof createNamespaceFormSchema>;

export const editNamespaceFormSchema = z.object({
  name: NamespaceNameSchema,
  description: z.string().optional(),
  mcpServerUuids: z.array(z.string()).optional(),
  user_id: z.string().nullable().optional(),
});

export type EditNamespaceFormData = z.infer<typeof editNamespaceFormSchema>;

export const CreateNamespaceRequestSchema = z.object({
  name: NamespaceNameSchema,
  description: z.string().optional(),
  mcpServerUuids: z.array(z.string().uuid()).optional(),
  user_id: z.string().nullable().optional(),
});

export const NamespaceSchema = z.object({
  uuid: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  user_id: z.string().nullable(),
  // Carried on every namespace response (list, listAll, get, create, update,
  // and the namespace embedded in endpoint responses) so the platform's
  // read-only state export can record which namespaces are allowlists.
  tool_policy: NamespaceToolPolicyEnum,
});

// Server within namespace schema - extends McpServerSchema with namespace-specific status
export const NamespaceServerSchema = McpServerSchema.extend({
  status: McpServerStatusEnum,
  error_status: McpServerErrorStatusEnum.optional(),
});

// Tool within namespace schema - extends ToolSchema with namespace-specific status and server info
export const NamespaceToolSchema = ToolSchema.extend({
  serverName: z.string(),
  serverUuid: z.string(),
  status: ToolStatusEnum, // Status from namespace tool mapping
  overrideName: z.string().nullable().optional(),
  overrideTitle: z.string().nullable().optional(),
  overrideDescription: z.string().nullable().optional(),
  overrideAnnotations: ToolAnnotationsSchema.nullable().optional(),
});

export const NamespaceWithServersSchema = NamespaceSchema.extend({
  servers: z.array(NamespaceServerSchema),
});

export const CreateNamespaceResponseSchema = z.object({
  success: z.boolean(),
  data: NamespaceSchema.optional(),
  message: z.string().optional(),
});

export const ListNamespacesResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(NamespaceSchema),
  message: z.string().optional(),
});

export const GetNamespaceResponseSchema = z.object({
  success: z.boolean(),
  data: NamespaceWithServersSchema.optional(),
  message: z.string().optional(),
});

// Get namespace tools from mapping table
export const GetNamespaceToolsRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
});

export const GetNamespaceToolsResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(NamespaceToolSchema),
  message: z.string().optional(),
});

export const UpdateNamespaceRequestSchema = z.object({
  uuid: z.string().uuid(),
  name: NamespaceNameSchema,
  description: z.string().optional(),
  mcpServerUuids: z.array(z.string().uuid()).optional(),
  user_id: z.string().nullable().optional(),
});

export const UpdateNamespaceResponseSchema = z.object({
  success: z.boolean(),
  data: NamespaceSchema.optional(),
  message: z.string().optional(),
});

export const DeleteNamespaceRequestSchema = z.object({
  uuid: z.string().uuid(),
});

export const DeleteNamespaceResponseSchema = z.object({
  success: z.boolean(),
  message: z.string().optional(),
});

// Namespace server status management schemas
export const UpdateNamespaceServerStatusRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
  serverUuid: z.string().uuid(),
  status: McpServerStatusEnum,
});

export const UpdateNamespaceServerStatusResponseSchema = z.object({
  success: z.boolean(),
  message: z.string().optional(),
});

// Namespace tool status management schemas
export const UpdateNamespaceToolStatusRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
  toolUuid: z.string().uuid(),
  serverUuid: z.string().uuid(),
  status: ToolStatusEnum,
});

export const UpdateNamespaceToolStatusResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

// What a tool's annotations declare. `not_read_only` includes the tools that
// declare nothing.
export const NamespaceToolAccessEnum = z.enum([
  "read_only",
  "not_read_only",
  "destructive",
]);

// Bulk status change: every tool of the namespace that all the given filters
// select. With none, every tool of the namespace.
export const BulkUpdateNamespaceToolStatusRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
  status: ToolStatusEnum,
  toolUuids: z.array(z.string().uuid()).min(1).max(10000).optional(),
  serverUuid: z.string().uuid().optional(),
  nameIncludes: z.string().max(200).optional(),
  access: NamespaceToolAccessEnum.optional(),
});

export const BulkUpdateNamespaceToolStatusResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  matched: z.number().int().nonnegative().optional(),
  changed: z.number().int().nonnegative().optional(),
});

// Namespace tool overrides management schemas
export const UpdateNamespaceToolOverridesRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
  toolUuid: z.string().uuid(),
  serverUuid: z.string().uuid(),
  overrideName: z.string().nullable().optional(),
  overrideTitle: z.string().nullable().optional(),
  overrideDescription: z.string().nullable().optional(),
  overrideAnnotations: ToolAnnotationsSchema.nullable().optional(),
});

export const UpdateNamespaceToolOverridesResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

// Namespace includes (migration 0049): a namespace mounts every server the
// namespaces it includes mount.
export const GetNamespaceIncludesRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
});

const NamespaceRefSchema = z.object({ uuid: z.string(), name: z.string() });

export const NamespaceIncludesSchema = z.object({
  includes: z.array(NamespaceRefSchema),
  includedBy: z.array(NamespaceRefSchema),
  // Every namespace above this one, so the UI does not offer one that would
  // close a loop.
  ancestors: z.array(z.string()),
  // The mounts this namespace has only through its includes.
  inheritedServers: z.array(
    z.object({
      serverUuid: z.string(),
      from: z.array(z.string()),
      offInIncluded: z.boolean(),
    }),
  ),
});

export const GetNamespaceIncludesResponseSchema = z.object({
  success: z.boolean(),
  data: NamespaceIncludesSchema.optional(),
  message: z.string().optional(),
});

export const SetNamespaceIncludesRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
  includedNamespaceUuids: z.array(z.string().uuid()).max(100),
});

export const SetNamespaceIncludesResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

// Refresh tools from MetaMCP connection
export const RefreshNamespaceToolsRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
  tools: z.array(
    z.object({
      name: z.string(), // This will contain "ServerName__toolName" format
      description: z.string().optional(),
      inputSchema: z.record(z.string(), z.any()),
      // Remove serverUuid since we'll resolve it from the tool name
    }),
  ),
});

// How much the tools a namespace serves weigh in an MCP client's context.
// `chars` counts the characters of the served definitions (name, description,
// input schema, annotations), from the stored catalog: output schemas are not
// stored, so they are not counted.
const ToolWeightSchema = z.object({
  tools: z.number().int().nonnegative(),
  servedTools: z.number().int().nonnegative(),
  servedChars: z.number().int().nonnegative(),
});

export const NamespaceWeightSchema = ToolWeightSchema.extend({
  namespaceUuid: z.string(),
  servers: z.array(
    ToolWeightSchema.extend({ serverUuid: z.string(), serverName: z.string() }),
  ),
  // What a client of each endpoint loads when it connects. In a lean listing:
  // the four search tools and the endpoint's favorites, not the whole catalog.
  endpoints: z.array(
    z.object({
      endpointUuid: z.string(),
      endpointName: z.string(),
      lean: z.boolean(),
      listedTools: z.number().int().nonnegative(),
      listedChars: z.number().int().nonnegative(),
    }),
  ),
});

export const ListNamespaceWeightsResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(NamespaceWeightSchema),
  message: z.string().optional(),
});

export type NamespaceWeight = z.infer<typeof NamespaceWeightSchema>;

// Set a namespace's tool policy (admin only). Flipping to `allowlist` hides
// every tool that has no ACTIVE row in the namespace at once; setting
// `allow_all` again is the rollback.
export const SetNamespaceToolPolicyRequestSchema = z.object({
  namespaceUuid: z.string().uuid(),
  toolPolicy: NamespaceToolPolicyEnum,
});

export const SetNamespaceToolPolicyResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  data: NamespaceSchema.optional(),
});

export const RefreshNamespaceToolsResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  toolsCreated: z.number().optional(),
  mappingsCreated: z.number().optional(),
});

// Type exports
export type CreateNamespaceRequest = z.infer<
  typeof CreateNamespaceRequestSchema
>;
export type Namespace = z.infer<typeof NamespaceSchema>;
export type NamespaceIncludes = z.infer<typeof NamespaceIncludesSchema>;
export type NamespaceServer = z.infer<typeof NamespaceServerSchema>;
export type NamespaceTool = z.infer<typeof NamespaceToolSchema>;
export type NamespaceWithServers = z.infer<typeof NamespaceWithServersSchema>;
export type CreateNamespaceResponse = z.infer<
  typeof CreateNamespaceResponseSchema
>;
export type ListNamespacesResponse = z.infer<
  typeof ListNamespacesResponseSchema
>;
export type GetNamespaceResponse = z.infer<typeof GetNamespaceResponseSchema>;
export type GetNamespaceToolsRequest = z.infer<
  typeof GetNamespaceToolsRequestSchema
>;
export type GetNamespaceToolsResponse = z.infer<
  typeof GetNamespaceToolsResponseSchema
>;
export type UpdateNamespaceRequest = z.infer<
  typeof UpdateNamespaceRequestSchema
>;
export type UpdateNamespaceResponse = z.infer<
  typeof UpdateNamespaceResponseSchema
>;
export type DeleteNamespaceRequest = z.infer<
  typeof DeleteNamespaceRequestSchema
>;
export type DeleteNamespaceResponse = z.infer<
  typeof DeleteNamespaceResponseSchema
>;
export type UpdateNamespaceServerStatusRequest = z.infer<
  typeof UpdateNamespaceServerStatusRequestSchema
>;
export type UpdateNamespaceServerStatusResponse = z.infer<
  typeof UpdateNamespaceServerStatusResponseSchema
>;
export type UpdateNamespaceToolStatusRequest = z.infer<
  typeof UpdateNamespaceToolStatusRequestSchema
>;
export type UpdateNamespaceToolStatusResponse = z.infer<
  typeof UpdateNamespaceToolStatusResponseSchema
>;
export type UpdateNamespaceToolOverridesRequest = z.infer<
  typeof UpdateNamespaceToolOverridesRequestSchema
>;
export type UpdateNamespaceToolOverridesResponse = z.infer<
  typeof UpdateNamespaceToolOverridesResponseSchema
>;
export type SetNamespaceToolPolicyRequest = z.infer<
  typeof SetNamespaceToolPolicyRequestSchema
>;
export type SetNamespaceToolPolicyResponse = z.infer<
  typeof SetNamespaceToolPolicyResponseSchema
>;

// Repository-specific schemas
export const NamespaceCreateInputSchema = z.object({
  name: z.string(),
  description: z.string().nullable().optional(),
  mcpServerUuids: z.array(z.string()).optional(),
  user_id: z.string().nullable().optional(),
});

export const NamespaceUpdateInputSchema = z.object({
  uuid: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  mcpServerUuids: z.array(z.string()).optional(),
  user_id: z.string().nullable().optional(),
});

export const NamespaceServerStatusUpdateSchema = z.object({
  namespaceUuid: z.string(),
  serverUuid: z.string(),
  status: McpServerStatusEnum,
});

export const NamespaceToolStatusUpdateSchema = z.object({
  namespaceUuid: z.string(),
  toolUuid: z.string(),
  serverUuid: z.string(),
  status: ToolStatusEnum,
});

export const NamespaceToolOverridesUpdateSchema = z.object({
  namespaceUuid: z.string(),
  toolUuid: z.string(),
  serverUuid: z.string(),
  overrideName: z.string().nullable().optional(),
  overrideTitle: z.string().nullable().optional(),
  overrideDescription: z.string().nullable().optional(),
  overrideAnnotations: ToolAnnotationsSchema.nullable().optional(),
});

export type NamespaceCreateInput = z.infer<typeof NamespaceCreateInputSchema>;
export type NamespaceUpdateInput = z.infer<typeof NamespaceUpdateInputSchema>;
export type NamespaceServerStatusUpdate = z.infer<
  typeof NamespaceServerStatusUpdateSchema
>;
export type NamespaceToolStatusUpdate = z.infer<
  typeof NamespaceToolStatusUpdateSchema
>;
export type NamespaceToolOverridesUpdate = z.infer<
  typeof NamespaceToolOverridesUpdateSchema
>;

// Database-specific schemas (raw database results with Date objects)
export const DatabaseNamespaceSchema = z.object({
  uuid: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  created_at: z.date(),
  updated_at: z.date(),
  user_id: z.string().nullable(),
  tool_policy: NamespaceToolPolicyEnum,
});

export const DatabaseNamespaceServerSchema = z.object({
  uuid: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  type: z.enum(["STDIO", "SSE", "STREAMABLE_HTTP"]),
  command: z.string().nullable(),
  args: z.array(z.string()),
  url: z.string().nullable(),
  env: z.record(z.string(), z.string()),
  bearerToken: z.string().nullable(),
  headers: z.record(z.string(), z.string()),
  created_at: z.date(),
  user_id: z.string().nullable(),
  set_aside_at: z.date().nullable().optional(),
  status: McpServerStatusEnum,
  error_status: McpServerErrorStatusEnum,
});

export const DatabaseNamespaceWithServersSchema =
  DatabaseNamespaceSchema.extend({
    servers: z.array(DatabaseNamespaceServerSchema),
  });

export const DatabaseNamespaceToolSchema = z.object({
  uuid: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  toolSchema: z.object({
    type: z.literal("object"),
    properties: z.record(z.string(), z.any()).optional(),
  }),
  annotations: ToolAnnotationsSchema.nullable().optional(),
  created_at: z.date(),
  updated_at: z.date(),
  mcp_server_uuid: z.string(),
  status: ToolStatusEnum,
  serverName: z.string(),
  serverUuid: z.string(),
  overrideName: z.string().nullable().optional(),
  overrideTitle: z.string().nullable().optional(),
  overrideDescription: z.string().nullable().optional(),
  overrideAnnotations: ToolAnnotationsSchema.nullable().optional(),
});

export type DatabaseNamespace = z.infer<typeof DatabaseNamespaceSchema>;
export type DatabaseNamespaceWithServers = z.infer<
  typeof DatabaseNamespaceWithServersSchema
>;
export type DatabaseNamespaceTool = z.infer<typeof DatabaseNamespaceToolSchema>;
export type NamespaceToolAccess = z.infer<typeof NamespaceToolAccessEnum>;
export type NamespaceToolBulkStatusUpdate = z.infer<
  typeof BulkUpdateNamespaceToolStatusRequestSchema
>;
