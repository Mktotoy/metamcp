import {
  CompleteUpstreamAuthorizationRequestSchema,
  CompleteUpstreamAuthorizationResponseSchema,
  GetOAuthSessionRequestSchema,
  GetOAuthSessionResponseSchema,
  UpsertOAuthSessionRequestSchema,
  StartUpstreamAuthorizationRequestSchema,
  StartUpstreamAuthorizationResponseSchema,
  UpsertOAuthSessionResponseSchema,
  UpstreamOAuthStatusRequestSchema,
  UpstreamOAuthReauthNeededResponseSchema,
  UpstreamOAuthStatusResponseSchema,
} from "@repo/zod-types";
import { z } from "zod";

import { adminProcedure, router } from "../../trpc";

// Define the OAuth router with procedure definitions
// The actual implementation will be provided by the backend
/** The server-side upstream OAuth procedures are optional for test doubles. */
function requireImpl<T>(impl: T | undefined): T {
  if (!impl) throw new Error("Upstream OAuth procedure not implemented");
  return impl;
}

export const createOAuthRouter = (
  // These are the implementation functions that the backend will provide
  implementations: {
    get: (
      input: z.infer<typeof GetOAuthSessionRequestSchema>,
      userId: string,
    ) => Promise<z.infer<typeof GetOAuthSessionResponseSchema>>;
    upsert: (
      input: z.infer<typeof UpsertOAuthSessionRequestSchema>,
      userId: string,
    ) => Promise<z.infer<typeof UpsertOAuthSessionResponseSchema>>;
    startAuthorization?: (
      input: z.infer<typeof StartUpstreamAuthorizationRequestSchema>,
      userId: string,
    ) => Promise<z.infer<typeof StartUpstreamAuthorizationResponseSchema>>;
    completeAuthorization?: (
      input: z.infer<typeof CompleteUpstreamAuthorizationRequestSchema>,
      userId: string,
    ) => Promise<z.infer<typeof CompleteUpstreamAuthorizationResponseSchema>>;
    status?: (
      input: z.infer<typeof UpstreamOAuthStatusRequestSchema>,
      userId: string,
    ) => Promise<z.infer<typeof UpstreamOAuthStatusResponseSchema>>;
    reauthNeeded?: (
      userId: string,
    ) => Promise<z.infer<typeof UpstreamOAuthReauthNeededResponseSchema>>;
  },
) => {
  return router({
    // Admin only: Get OAuth session by MCP server UUID, for a server the
    // caller may see (public, or the caller's own: the rule `mcpServers.get`
    // applies, judged by the implementation, which is handed the caller's id).
    // The response is the raw upstream credential set for that MCP server — `tokens`
    // (access_token + refresh_token), `client_information` (client_id +
    // client_secret) and `code_verifier`, all unredacted (see
    // `apps/backend/src/db/serializers/oauth-sessions.serializer.ts`). It is
    // server config, not per-user data: there is no per-caller row here, so
    // `protectedProcedure` handed every member the gateway's credentials for
    // every upstream MCP server. Gated to match its sibling `upsert`, which
    // writes the same records.
    get: adminProcedure
      .input(GetOAuthSessionRequestSchema)
      .output(GetOAuthSessionResponseSchema)
      .query(async ({ input, ctx }) => {
        return await implementations.get(input, ctx.user.id);
      }),

    // Admin only: Upsert OAuth session — writes upstream MCP-server OAuth
    // client credentials/tokens, a server-config surface, not a per-user one.
    // Same server rule as `get`.
    upsert: adminProcedure
      .input(UpsertOAuthSessionRequestSchema)
      .output(UpsertOAuthSessionResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await implementations.upsert(input, ctx.user.id);
      }),

    // Admin only, server-side upstream OAuth: discovery, registration and
    // PKCE run in the backend; only the authorization URL reaches the browser.
    startAuthorization: adminProcedure
      .input(StartUpstreamAuthorizationRequestSchema)
      .output(StartUpstreamAuthorizationResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await requireImpl(implementations.startAuthorization)(
          input,
          ctx.user.id,
        );
      }),

    // Admin only: finish it from the callback query or a pasted loopback URL.
    completeAuthorization: adminProcedure
      .input(CompleteUpstreamAuthorizationRequestSchema)
      .output(CompleteUpstreamAuthorizationResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await requireImpl(implementations.completeAuthorization)(
          input,
          ctx.user.id,
        );
      }),

    // Admin only: servers needing a new consent, for the list badge. Reads
    // stored state only: it never starts an upstream connection.
    reauthNeeded: adminProcedure
      .output(UpstreamOAuthReauthNeededResponseSchema)
      .query(async ({ ctx }) => {
        return await requireImpl(implementations.reauthNeeded)(ctx.user.id);
      }),

    // Admin only: grant state for the server page, no credential exposed.
    status: adminProcedure
      .input(UpstreamOAuthStatusRequestSchema)
      .output(UpstreamOAuthStatusResponseSchema)
      .query(async ({ input, ctx }) => {
        return await requireImpl(implementations.status)(input, ctx.user.id);
      }),
  });
};
