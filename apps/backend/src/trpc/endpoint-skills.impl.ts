import type { AuditActor } from "@repo/trpc";
import type {
  EndpointSkills,
  EndpointSkillsResponse,
  GetEndpointSkillsRequest,
  SetEndpointSkillsRequest,
} from "@repo/zod-types";

import logger from "@/utils/logger";

import {
  endpointSkillsRepository,
  type EndpointSkillsRow,
} from "../db/repositories/endpoint-skills.repo";
import { endpointsRepository } from "../db/repositories/endpoints.repo";
import { emitAdminEvent } from "../lib/audit/admin-event";
import { clampAuditText } from "../lib/audit/audit-emitter";
import { describeDbError } from "../lib/db-error-summary";
import { SkillsDirectoryError, skillsRoot } from "../lib/skills/skills-root";
import { forgetSkills, servedSkills } from "../lib/skills/skills-service";

/**
 * Admin read and write of an endpoint's skills settings (migration 0052).
 * Ownership follows `endpoints.update`: a public endpoint, or the caller's own.
 */
type Endpoint = { uuid: string; name: string; user_id?: string | null };

const refused = (message: string): EndpointSkillsResponse => ({
  success: false,
  message,
});

async function ownedEndpoint(
  uuid: string,
  userId: string,
): Promise<Endpoint | string> {
  const endpoint = await endpointsRepository.findByUuid(uuid);
  if (!endpoint) return "Endpoint not found";
  if (endpoint.user_id && endpoint.user_id !== userId) {
    return "Access denied: You can only change settings of endpoints you own";
  }
  return endpoint;
}

/** What the folder holds now, or why it cannot be served. */
async function preview(endpoint: Endpoint, directory: string) {
  try {
    const { names, problems } = await servedSkills(endpoint, directory, {
      fresh: true,
    });
    return { skills: names, problems, usable: true };
  } catch (error) {
    if (!(error instanceof SkillsDirectoryError)) {
      logger.error("Error reading a skills folder:", describeDbError(error));
    }
    const problem =
      error instanceof SkillsDirectoryError
        ? error.message
        : "The folder could not be read.";
    return { skills: [], problems: [problem], usable: false };
  }
}

const toWire = (
  uuid: string,
  row: EndpointSkillsRow | undefined,
  shown: { skills: string[]; problems: string[] },
): EndpointSkills => ({
  endpoint_uuid: uuid,
  enabled: row?.enabled ?? false,
  directory: row?.directory ?? null,
  updated_at: row?.updated_at.toISOString() ?? null,
  root_configured: skillsRoot() !== undefined,
  skills: shown.skills,
  problems: shown.problems,
});

const NOTHING = { skills: [], problems: [] };

export const endpointSkillsImplementations = {
  get: async (
    input: GetEndpointSkillsRequest,
    userId: string,
  ): Promise<EndpointSkillsResponse> => {
    try {
      const endpoint = await ownedEndpoint(input.endpoint_uuid, userId);
      if (typeof endpoint === "string") return refused(endpoint);
      const row = await endpointSkillsRepository.findByEndpointUuid(
        endpoint.uuid,
      );
      const shown =
        row?.enabled && row.directory
          ? await preview(endpoint, row.directory)
          : NOTHING;
      return { success: true, data: toWire(endpoint.uuid, row, shown) };
    } catch (error) {
      logger.error("Error reading endpoint skills:", describeDbError(error));
      return refused("Failed to read endpoint skills");
    }
  },

  set: async (
    input: SetEndpointSkillsRequest,
    userId: string,
    actor?: AuditActor,
  ): Promise<EndpointSkillsResponse> => {
    try {
      const endpoint = await ownedEndpoint(input.endpoint_uuid, userId);
      if (typeof endpoint === "string") return refused(endpoint);
      const { enabled, directory } = input;

      let shown: { skills: string[]; problems: string[] } = NOTHING;
      if (enabled) {
        if (!directory) return refused("Choose a folder first.");
        const found = await preview(endpoint, directory);
        // Saving a folder that cannot be served would look like it worked.
        if (!found.usable) return refused(found.problems[0]);
        shown = found;
      } else {
        await forgetSkills(endpoint.uuid);
      }

      const row = await endpointSkillsRepository.upsert({
        endpoint_uuid: endpoint.uuid,
        enabled,
        directory,
      });
      emitAdminEvent(actor, {
        action: "endpoint.skills.set",
        target_type: "endpoint",
        target_id: endpoint.uuid,
        detail: {
          name: clampAuditText(endpoint.name, 100),
          enabled,
          directory,
          skills: shown.skills.length,
        },
      });
      return { success: true, data: toWire(endpoint.uuid, row, shown) };
    } catch (error) {
      logger.error("Error saving endpoint skills:", describeDbError(error));
      return refused("Failed to save endpoint skills");
    }
  },
};
