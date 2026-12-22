import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

import type { AffectedNamespace } from "../db/repositories/namespace-includes.repo";
import { clearFilterCache } from "../lib/metamcp/metamcp-middleware/filter-tools.functional";
import { clearOverrideCache } from "../lib/metamcp/metamcp-middleware/tool-overrides.functional";
import { metaMcpServerPool } from "../lib/metamcp/metamcp-server-pool";
import { notifyNamespaceMountChange } from "../lib/metamcp/namespace-mount-events";

/**
 * After a commit that changed inherited mounts: the in-memory work a mount
 * change needs, for each namespace it reached. Live sessions are told at once;
 * the idle and OpenAPI rebuilds run on and a failure there is only logged.
 */
export function refreshAffectedNamespaces(
  affected: readonly AffectedNamespace[] = [],
): void {
  for (const { namespaceUuid, serverUuids } of affected) {
    clearFilterCache(namespaceUuid);
    clearOverrideCache(namespaceUuid);
    for (const serverUuid of serverUuids) {
      notifyNamespaceMountChange(namespaceUuid, serverUuid);
    }
    Promise.all([
      metaMcpServerPool.invalidateIdleServer(namespaceUuid),
      metaMcpServerPool.invalidateOpenApiSessions([namespaceUuid]),
    ]).catch((error) => {
      logger.error(
        `Error refreshing namespace ${namespaceUuid} after an included namespace changed:`,
        describeDbError(error),
      );
    });
  }
}

/**
 * The audit detail naming the other namespaces a write reached through their
 * includes. Nothing when it reached none.
 */
export function includedInDetail(
  affected: readonly AffectedNamespace[] = [],
  ownUuid: string,
): { propagated_to?: string[] } {
  const others = affected
    .map((entry) => entry.namespaceUuid)
    .filter((uuid) => uuid !== ownUuid);
  return others.length > 0 ? { propagated_to: others } : {};
}
