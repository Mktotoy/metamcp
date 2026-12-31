import type { Implementation } from "@modelcontextprotocol/sdk/types.js";

/** What a backend says about itself when it answers `initialize`. */
export type ServerIdentity = Pick<Implementation, "icons" | "websiteUrl">;

/**
 * The icons and site each connected backend declares. Display only, and in
 * memory: the next connection fills it again.
 */
const identities = new Map<string, ServerIdentity>();

export function noteServerIdentity(
  serverUuid: string,
  implementation: Implementation | undefined,
): void {
  const { icons, websiteUrl } = implementation ?? {};
  if (icons?.length || websiteUrl) {
    identities.set(serverUuid, { icons, websiteUrl });
  } else {
    identities.delete(serverUuid);
  }
}

export const serverIdentity = (serverUuid: string) =>
  identities.get(serverUuid);
