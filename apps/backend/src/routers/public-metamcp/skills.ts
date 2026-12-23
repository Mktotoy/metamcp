import { toNodeHandler } from "@modelcontextprotocol/node";
import express from "express";

import { describeDbError } from "@/lib/db-error-summary";
import { refuseDeclaredOversize } from "@/lib/metamcp/mcp-request-body-limit";
import { SkillsDirectoryError } from "@/lib/skills/skills-root";
import { forgetSkills, servedSkills } from "@/lib/skills/skills-service";
import {
  type ApiKeyAuthenticatedRequest,
  authenticateApiKey,
} from "@/middleware/api-key-oauth.middleware";
import { lookupEndpoint } from "@/middleware/lookup-endpoint-middleware";
import { rateLimitMiddleware } from "@/middleware/rate-limit.middleware";
import logger from "@/utils/logger";

/**
 * `/metamcp/:endpoint_name/skills`: the endpoint's Agent Skills, through the MCP
 * Skills extension (SEP-2640). A route of its own so that `/mcp`, `/sse` and
 * `/api` answer exactly as they did, `server/discover` included.
 *
 * Same lookup, authentication and rate limits as `/mcp`, in the same order. An
 * endpoint without skills answers 404, and only to an authenticated caller.
 */
const skillsRouter = express.Router();

const NOT_SERVED = {
  error: "not_found",
  error_description: "This endpoint does not serve skills.",
};

skillsRouter.all(
  "/:endpoint_name/skills",
  lookupEndpoint,
  authenticateApiKey,
  rateLimitMiddleware,
  refuseDeclaredOversize,
  async (req, res) => {
    const { endpoint } = req as ApiKeyAuthenticatedRequest;
    try {
      // Lazy, so suites that load the router keep a database-free graph (see
      // lib/metamcp/endpoint-presentation-resolver).
      const { endpointSkillsRepository } = await import(
        "../../db/repositories/endpoint-skills.repo"
      );
      const settings = await endpointSkillsRepository.findByEndpointUuid(
        endpoint.uuid,
      );
      if (!settings?.enabled || !settings.directory) {
        // Turned off on another instance or by a database edit: end the streams.
        await forgetSkills(endpoint.uuid);
        res.status(404).json(NOT_SERVED);
        return;
      }
      const { handler } = await servedSkills(endpoint, settings.directory);
      await toNodeHandler(handler)(req, res);
    } catch (error) {
      const reason =
        error instanceof SkillsDirectoryError
          ? error.message
          : describeDbError(error);
      logger.error(`Skills of endpoint ${endpoint.name} not served:`, reason);
      if (!res.headersSent) {
        res.status(503).json({
          error: "skills_unavailable",
          error_description: "The skills of this endpoint cannot be read.",
        });
      }
    }
  },
);

export default skillsRouter;
