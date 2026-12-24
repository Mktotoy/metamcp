import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

import type { EndpointPresentationRow } from "../../db/repositories/endpoint-presentation.repo";
import {
  effectivePresentation,
  leanListingEnabled,
  presentationEnabled,
  type SessionPresentation,
} from "./endpoint-presentation";
import { type LeanFavorites, RANKED_CANDIDATES } from "./lean-favorites";

/**
 * The favorites a new lean session lists, or `undefined` for none. A usage read
 * that fails leaves the pinned tools.
 */
async function favoritesOf(
  row: EndpointPresentationRow,
): Promise<LeanFavorites | undefined> {
  const pinned = row.pinned_tools;
  let ranked: string[] = [];
  if (row.favorite_count > 0) {
    try {
      const { endpointPresentationRepository } = await import(
        "../../db/repositories/endpoint-presentation.repo"
      );
      ranked = await endpointPresentationRepository.mostUsedTools(
        row.endpoint_uuid,
        RANKED_CANDIDATES,
      );
    } catch (error) {
      logger.warn(
        "Tool usage could not be read; this session lists its pinned tools only.",
        describeDbError(error),
      );
    }
  }
  return pinned.length + ranked.length > 0
    ? { pinned, ranked, count: row.favorite_count }
    : undefined;
}

/**
 * The presentation a NEW session on this endpoint is served, read once at
 * `initialize` by the router (the endpoint is known there; the proxy knows only
 * the namespace).
 *
 * Returns `undefined`, the default presentation, when the endpoint is unknown,
 * the kill switch is off (no database read at all in that case), the endpoint
 * has no row, or the row is all-default.
 *
 * NEVER THROWS, and fails open to today's behaviour. Presentation is cosmetic:
 * a title, a paragraph of guidance and a trimmed listing. It must never be the
 * reason an `initialize` fails, so a database error here logs one WARN (which
 * names no setting and carries no administrator text) and the session is served
 * as every session was before the feature existed.
 *
 * The repository is imported lazily, inside the try, the way
 * `auditing.functional.ts` imports its own: this module is on the router's
 * import graph, and the router suites that run with the database mocked must
 * keep a database-free graph. An import failure takes the same fail-open path.
 */
export async function resolveSessionPresentation(
  endpointUuid: string | undefined,
): Promise<SessionPresentation | undefined> {
  if (!endpointUuid || !presentationEnabled()) return undefined;
  try {
    const { endpointPresentationRepository } = await import(
      "../../db/repositories/endpoint-presentation.repo"
    );
    const row =
      await endpointPresentationRepository.findByEndpointUuid(endpointUuid);
    if (!row) return undefined;
    const favorites =
      row.tool_listing === "lean" && leanListingEnabled()
        ? await favoritesOf(row)
        : undefined;
    return effectivePresentation({
      ...(favorites ? { favorites } : {}),
      ...(row.title !== null ? { title: row.title } : {}),
      ...(row.instructions !== null ? { instructions: row.instructions } : {}),
      toolListing: row.tool_listing,
      omitOutputSchemas: row.omit_output_schemas,
    });
  } catch (error) {
    logger.warn(
      "Endpoint presentation could not be read; serving this session with the default presentation.",
      describeDbError(error),
    );
    return undefined;
  }
}
