import type { NamespaceWeight } from "@repo/zod-types";
import { eq, isNull, or } from "drizzle-orm";

import { db } from "../db";
import { endpointPresentationRepository } from "../db/repositories/endpoint-presentation.repo";
import {
  namespaceWeightsRepository,
  type ServedTool,
} from "../db/repositories/namespace-weights.repo";
import { endpointsTable } from "../db/schema";
import { RANKED_CANDIDATES } from "./metamcp/lean-favorites";
import { leanMetaTools } from "./metamcp/lean-listing";

/**
 * The favorites a lean endpoint lists, chosen as `favoriteTools` does for a
 * session: every pinned tool served, then the most used ones, up to `count`.
 */
export function listedFavorites(
  served: readonly ServedTool[],
  pinned: readonly string[],
  ranked: readonly string[],
  count: number,
): ServedTool[] {
  const byName = new Map<string, ServedTool>();
  for (const tool of served) byName.set(tool.listed, tool);
  for (const tool of served) {
    if (!byName.has(tool.original)) byName.set(tool.original, tool);
  }
  const chosen = new Set<ServedTool>();
  const take = (names: readonly string[], room: number) => {
    for (const name of names) {
      if (room <= 0) return;
      const tool = byName.get(name);
      if (!tool || chosen.has(tool)) continue;
      chosen.add(tool);
      room -= 1;
    }
  };
  take(pinned, pinned.length);
  take(ranked, count);
  return [...chosen];
}

/** What each namespace serves, and what each of its endpoints lists. */
export async function weighNamespaces(
  userId: string,
): Promise<NamespaceWeight[]> {
  const [weights, endpoints, presentations] = await Promise.all([
    namespaceWeightsRepository.listAccessibleToUser(userId),
    db
      .select({
        uuid: endpointsTable.uuid,
        name: endpointsTable.name,
        namespaceUuid: endpointsTable.namespace_uuid,
      })
      .from(endpointsTable)
      .where(
        or(isNull(endpointsTable.user_id), eq(endpointsTable.user_id, userId)),
      )
      .orderBy(endpointsTable.name),
    endpointPresentationRepository.findAccessibleToUser(userId),
  ]);
  const weightOf = new Map(weights.map((w) => [w.namespaceUuid, w]));
  const presentationOf = new Map(
    presentations.map((p) => [p.endpoint_uuid, p]),
  );
  const metaTools = leanMetaTools();
  const metaChars = metaTools.reduce(
    (sum, tool) => sum + JSON.stringify(tool).length + 1,
    0,
  );

  const measured = await Promise.all(
    endpoints.map(async (endpoint) => {
      const weight = weightOf.get(endpoint.namespaceUuid);
      if (!weight) return undefined;
      const of = { endpointUuid: endpoint.uuid, endpointName: endpoint.name };
      const shown = presentationOf.get(endpoint.uuid);
      if (shown?.tool_listing !== "lean") {
        const listedTools = weight.servedTools;
        const listedChars = weight.servedChars;
        return {
          weight,
          row: { ...of, lean: false, listedTools, listedChars },
        };
      }
      const count = shown.favorite_count;
      const ranked =
        count > 0
          ? await endpointPresentationRepository.mostUsedTools(
              endpoint.uuid,
              RANKED_CANDIDATES,
            )
          : [];
      const favorites = listedFavorites(
        await namespaceWeightsRepository.servedToolsNamed(
          endpoint.namespaceUuid,
          [...new Set([...shown.pinned_tools, ...ranked])],
        ),
        shown.pinned_tools,
        ranked,
        count,
      );
      const listedTools = metaTools.length + favorites.length;
      const listedChars = favorites.reduce((n, t) => n + t.chars, metaChars);
      return { weight, row: { ...of, lean: true, listedTools, listedChars } };
    }),
  );
  for (const item of measured) item?.weight.endpoints.push(item.row);
  return weights;
}
