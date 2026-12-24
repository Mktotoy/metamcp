import {
  GetEndpointPresentationRequestSchema,
  GetEndpointPresentationResponseSchema,
  ListEndpointPresentationsResponseSchema,
  SetEndpointPresentationRequestSchema,
  SetEndpointPresentationResponseSchema,
  UpdateEndpointPresentationRequestSchema,
} from "@repo/zod-types";
import { z } from "zod";

import {
  adminProcedure,
  type AuditActor,
  auditActor,
  router,
} from "../../trpc";

/**
 * Per-endpoint presentation settings (migration 0044): the title and
 * instructions a client receives at connection, the output-schema trim, and the
 * tool listing mode.
 *
 * `get` and `set` serve the panel and stay a human administrator's: an
 * admin-plane key of either scope is refused by the scope middleware before any
 * of this runs. `list` and `update` are in the operator set, for
 * `/admin-mcp`: an update carries a reason, spends the change budget and is
 * audited with the text, because the text reaches models. The `sync` scope has
 * none of the four. A browser session whose user is not an administrator is
 * refused by `adminProcedure`, reads included: the settings say what every
 * client of the endpoint is told.
 */
export const createEndpointPresentationRouter = (implementations: {
  get: (
    input: z.infer<typeof GetEndpointPresentationRequestSchema>,
    userId: string,
  ) => Promise<z.infer<typeof GetEndpointPresentationResponseSchema>>;
  set: (
    input: z.infer<typeof SetEndpointPresentationRequestSchema>,
    userId: string,
    actor: AuditActor,
  ) => Promise<z.infer<typeof SetEndpointPresentationResponseSchema>>;
  list: (
    userId: string,
  ) => Promise<z.infer<typeof ListEndpointPresentationsResponseSchema>>;
  update: (
    input: z.infer<typeof UpdateEndpointPresentationRequestSchema>,
    userId: string,
    actor: AuditActor,
  ) => Promise<z.infer<typeof SetEndpointPresentationResponseSchema>>;
}) => {
  return router({
    get: adminProcedure
      .input(GetEndpointPresentationRequestSchema)
      .output(GetEndpointPresentationResponseSchema)
      .query(async ({ input, ctx }) => {
        return implementations.get(input, ctx.user.id);
      }),

    set: adminProcedure
      .input(SetEndpointPresentationRequestSchema)
      .output(SetEndpointPresentationResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return implementations.set(input, ctx.user.id, auditActor(ctx));
      }),

    list: adminProcedure
      .output(ListEndpointPresentationsResponseSchema)
      .query(async ({ ctx }) => implementations.list(ctx.user.id)),

    update: adminProcedure
      .input(UpdateEndpointPresentationRequestSchema)
      .output(SetEndpointPresentationResponseSchema)
      .mutation(async ({ input, ctx }) =>
        implementations.update(input, ctx.user.id, auditActor(ctx)),
      ),
  });
};
