import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * The id `next build` gave this build, or null when there is none (`next dev`).
 *
 * Read from `.next/BUILD_ID` instead of a version variable, so it changes with
 * every image that carries a new frontend build and needs no build argument.
 * Read once: a new build always comes with a new process.
 */
let cached: string | null | undefined;

export function getBuildId(): string | null {
  if (cached === undefined) {
    cached = readBuildId(process.cwd());
  }
  return cached;
}

export function readBuildId(appDir: string): string | null {
  if (process.env.NODE_ENV === "development") return null;
  try {
    const id = readFileSync(path.join(appDir, ".next", "BUILD_ID"), "utf8");
    return id.trim() || null;
  } catch {
    return null;
  }
}
