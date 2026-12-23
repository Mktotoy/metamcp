import {
  EndpointSkillsResponseSchema,
  GetEndpointSkillsRequestSchema,
  SetEndpointSkillsRequestSchema,
} from "@repo/zod-types";
import { z } from "zod";

import {
  adminProcedure,
  type AuditActor,
  auditActor,
  router,
} from "../../trpc";

/**
 * Per-endpoint skills settings (migration 0052). Skills are instructions a
 * model follows, so this is a human administrator's act like
 * `endpointPresentation`: in neither admin-plane procedure set.
 */
export const createEndpointSkillsRouter = (implementations: {
  get: (
    input: z.infer<typeof GetEndpointSkillsRequestSchema>,
    userId: string,
  ) => Promise<z.infer<typeof EndpointSkillsResponseSchema>>;
  set: (
    input: z.infer<typeof SetEndpointSkillsRequestSchema>,
    userId: string,
    actor: AuditActor,
  ) => Promise<z.infer<typeof EndpointSkillsResponseSchema>>;
}) => {
  return router({
    get: adminProcedure
      .input(GetEndpointSkillsRequestSchema)
      .output(EndpointSkillsResponseSchema)
      .query(async ({ input, ctx }) =>
        implementations.get(input, ctx.user.id),
      ),

    set: adminProcedure
      .input(SetEndpointSkillsRequestSchema)
      .output(EndpointSkillsResponseSchema)
      .mutation(async ({ input, ctx }) =>
        implementations.set(input, ctx.user.id, auditActor(ctx)),
      ),
  });
};
