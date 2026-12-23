import { realpath, stat } from "node:fs/promises";
import path from "node:path";

import { SkillsDirectorySchema } from "@repo/zod-types";

/**
 * The folder every endpoint's skills folder must be inside. Set by whoever runs
 * the gateway, so an administrator of the UI can choose among the folders
 * mounted for this purpose and never publish another part of the disk.
 */
export function skillsRoot(): string | undefined {
  const value = process.env.MCP_SKILLS_ROOT?.trim();
  return value && path.isAbsolute(value) ? value : undefined;
}

/** Why a folder cannot be served. Safe to show: it names no server path. */
export class SkillsDirectoryError extends Error {}

/**
 * The real path of `directory` under the root. Symbolic links are resolved
 * before the comparison, so a link cannot lead outside the root.
 */
export async function resolveSkillsDirectory(
  directory: string,
): Promise<string> {
  const root = skillsRoot();
  if (!root) {
    throw new SkillsDirectoryError("MCP_SKILLS_ROOT is not set.");
  }
  if (!SkillsDirectorySchema.safeParse(directory).success) {
    throw new SkillsDirectoryError("The folder path is not valid.");
  }
  let realRoot: string;
  let resolved: string;
  try {
    realRoot = await realpath(root);
    resolved = await realpath(path.join(realRoot, directory));
    if (!(await stat(resolved)).isDirectory()) throw new Error("not a folder");
  } catch {
    throw new SkillsDirectoryError("The folder was not found.");
  }
  if (!resolved.startsWith(realRoot + path.sep)) {
    throw new SkillsDirectoryError("The folder is outside the skills root.");
  }
  return resolved;
}
