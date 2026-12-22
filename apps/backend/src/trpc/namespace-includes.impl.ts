import type { AuditActor } from "@repo/trpc";
import type {
  GetNamespaceIncludesRequestSchema,
  GetNamespaceIncludesResponseSchema,
  SetNamespaceIncludesRequestSchema,
  SetNamespaceIncludesResponseSchema,
} from "@repo/zod-types";
import type { z } from "zod";

import { clientSafeMessage } from "@/lib/client-safe-error";
import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

import {
  namespaceIncludesRepository,
  namespacesRepository,
} from "../db/repositories";
import { OwnershipRefusal } from "../db/repositories/ownership-invariant";
import { emitAdminEvent } from "../lib/audit/admin-event";
import {
  includedInDetail,
  refreshAffectedNamespaces,
} from "./namespace-includes.refresh";
import { logRefusal } from "./refusal-log";

/**
 * `namespaces.getIncludes` and `namespaces.setIncludes`: which namespaces a
 * namespace includes (db/repositories/namespace-includes.repo has the rules).
 */
export const namespaceIncludesImplementations = {
  getIncludes: async (
    input: z.infer<typeof GetNamespaceIncludesRequestSchema>,
    userId: string,
  ): Promise<z.infer<typeof GetNamespaceIncludesResponseSchema>> => {
    try {
      const namespace = await namespacesRepository.findByUuid(
        input.namespaceUuid,
      );
      if (!namespace || (namespace.user_id && namespace.user_id !== userId)) {
        return { success: false as const, message: "Namespace not found" };
      }
      return {
        success: true as const,
        data: await namespaceIncludesRepository.describe(
          input.namespaceUuid,
          userId,
        ),
      };
    } catch (error) {
      logger.error("Error reading namespace includes:", describeDbError(error));
      return {
        success: false as const,
        message: "Failed to read the included namespaces",
      };
    }
  },

  setIncludes: async (
    input: z.infer<typeof SetNamespaceIncludesRequestSchema>,
    userId: string,
    actor?: AuditActor,
  ): Promise<z.infer<typeof SetNamespaceIncludesResponseSchema>> => {
    try {
      const written = await namespaceIncludesRepository.setIncludes({
        namespaceUuid: input.namespaceUuid,
        childUuids: input.includedNamespaceUuids,
        callerUserId: userId,
      });
      refreshAffectedNamespaces(written.affected);
      emitAdminEvent(actor, {
        action: "namespace.includes",
        target_type: "namespace",
        target_id: input.namespaceUuid,
        detail: {
          name: written.name,
          previous_includes: written.previous,
          includes: written.current,
          ...includedInDetail(written.affected, input.namespaceUuid),
        },
      });
      return {
        success: true as const,
        message: "Included namespaces updated successfully",
      };
    } catch (error) {
      if (error instanceof OwnershipRefusal) {
        logRefusal(error, "a namespace includes change");
      } else {
        logger.error(
          "Error updating namespace includes:",
          describeDbError(error),
        );
      }
      return { success: false as const, message: clientSafeMessage(error) };
    }
  },
};
