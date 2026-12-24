import type { AuditActor } from "@repo/trpc";
import type {
  GetNamespaceIncludesRequestSchema,
  GetNamespaceIncludesResponseSchema,
  SetNamespaceIncludesRequestSchema,
  SetNamespaceIncludesResponseSchema,
} from "@repo/zod-types";
import { TRPCError } from "@trpc/server";
import type { z } from "zod";

import { clientSafeMessage } from "@/lib/client-safe-error";
import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

import {
  namespaceIncludesRepository,
  namespacesRepository,
} from "../db/repositories";
import { OwnershipRefusal } from "../db/repositories/ownership-invariant";
import { writeCallerOf } from "../db/repositories/write-caller";
import { withAdminAudit } from "../lib/audit/admin-write";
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
        message: clientSafeMessage(
          error,
          "Failed to read the included namespaces",
        ),
      };
    }
  },

  setIncludes: async (
    input: z.infer<typeof SetNamespaceIncludesRequestSchema>,
    userId: string,
    actor?: AuditActor,
  ): Promise<z.infer<typeof SetNamespaceIncludesResponseSchema>> => {
    try {
      // One transaction with its audit row for an admin-plane key, best-effort
      // for a person.
      const written = await withAdminAudit(
        actor,
        (...tx) =>
          namespaceIncludesRepository.setIncludes(
            {
              namespaceUuid: input.namespaceUuid,
              childUuids: input.includedNamespaceUuids,
              callerUserId: userId,
            },
            writeCallerOf(actor),
            ...tx,
          ),
        ({ name, previous, current, affected }) => ({
          action: "namespace.includes",
          target_type: "namespace",
          target_id: input.namespaceUuid,
          detail: {
            name,
            // What the change budget classes the write by.
            includes_added: current.filter((uuid) => !previous.includes(uuid))
              .length,
            previous_includes: previous,
            includes: current,
            ...includedInDetail(affected, input.namespaceUuid),
          },
        }),
      );
      refreshAffectedNamespaces(written.affected);
      return {
        success: true as const,
        message: "Included namespaces updated successfully",
      };
    } catch (error) {
      // A coded refusal (the change budget) reaches the caller as itself.
      if (error instanceof TRPCError) throw error;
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
