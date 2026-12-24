import type { Tool } from "@modelcontextprotocol/sdk/types.js";

import { type LeanListing, listedTargetOf } from "./lean-listing";

/**
 * The favorites of a lean endpoint: tools it lists directly, beside the four
 * meta tools. Names only, fixed when the session starts, so the list a client
 * holds does not move under it. Pure, like `lean-listing.ts`.
 */
export interface LeanFavorites {
  /** Chosen by the administrator. */
  readonly pinned: readonly string[];
  /** The most used tools, best first: more than `count`, to replace missing ones. */
  readonly ranked: readonly string[];
  readonly count: number;
}

/** How many ranked names a session keeps. */
export const RANKED_CANDIDATES = 30;

/**
 * The favorites this listing holds, in name order. The listing is what the
 * namespace policy lets this session see, so a favorite that is switched off or
 * whose server is down is left out. A name matches the listed name or the
 * original one, and a listed name two tools share is never a favorite.
 */
export function favoriteTools(
  listing: LeanListing,
  favorites: LeanFavorites,
): Tool[] {
  const byName = new Map<string, Tool>();
  for (const tool of listing.tools) {
    const target = listedTargetOf(listing, tool.name);
    if (target === undefined) continue;
    byName.set(tool.name, tool);
    if (!byName.has(target)) byName.set(target, tool);
  }
  const chosen = new Set<Tool>();
  const take = (names: readonly string[], room: number) => {
    for (const name of names) {
      if (room <= 0) return;
      const tool = byName.get(name);
      if (!tool || chosen.has(tool)) continue;
      chosen.add(tool);
      room -= 1;
    }
  };
  take(favorites.pinned, favorites.pinned.length);
  take(favorites.ranked, favorites.count);
  return [...chosen].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
}
