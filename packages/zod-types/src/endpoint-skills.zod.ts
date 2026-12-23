import { z } from "zod";

/**
 * Per-endpoint skills settings (migration 0052): whether
 * `/metamcp/<name>/skills` serves anything, and the folder it serves.
 *
 * `directory` is relative to the gateway's `MCP_SKILLS_ROOT`. The grammar
 * leaves no way to write an absolute path, a `..` or a hidden folder; the
 * gateway also resolves symbolic links and refuses a folder outside the root.
 */
export const SKILLS_DIRECTORY_MAX = 255;
export const SKILLS_DIRECTORY_PATTERN =
  /^[A-Za-z0-9_][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/;

export const SkillsDirectorySchema = z
  .string()
  .trim()
  .max(SKILLS_DIRECTORY_MAX)
  .regex(
    SKILLS_DIRECTORY_PATTERN,
    "Must be a folder path relative to the skills root, such as team/skills.",
  );

export const EndpointSkillsSchema = z.object({
  endpoint_uuid: z.string(),
  enabled: z.boolean(),
  directory: z.string().nullable(),
  updated_at: z.string().nullable(),
  /** False when `MCP_SKILLS_ROOT` is not set: no endpoint serves skills. */
  root_configured: z.boolean(),
  /** What the folder serves now. Empty when disabled or unreadable. */
  skills: z.array(z.string()),
  /** Skills left out, or why the folder cannot be served. */
  problems: z.array(z.string()),
});

export const GetEndpointSkillsRequestSchema = z.object({
  endpoint_uuid: z.string().uuid(),
});

export const SetEndpointSkillsRequestSchema = z
  .object({
    endpoint_uuid: z.string().uuid(),
    enabled: z.boolean(),
    directory: SkillsDirectorySchema.nullable(),
  })
  .refine((value) => !value.enabled || value.directory !== null, {
    path: ["directory"],
    message: "Choose a folder before turning skills on.",
  });

export const EndpointSkillsResponseSchema = z.object({
  success: z.boolean(),
  data: EndpointSkillsSchema.optional(),
  message: z.string().optional(),
});

export type EndpointSkills = z.infer<typeof EndpointSkillsSchema>;
export type GetEndpointSkillsRequest = z.infer<
  typeof GetEndpointSkillsRequestSchema
>;
export type SetEndpointSkillsRequest = z.infer<
  typeof SetEndpointSkillsRequestSchema
>;
export type EndpointSkillsResponse = z.infer<
  typeof EndpointSkillsResponseSchema
>;
