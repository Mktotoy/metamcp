import {
  BulkImportMcpServersRequestSchema,
  BulkImportMcpServersResponseSchema,
  CreateMcpServerRequestSchema,
  CreateMcpServerResponseSchema,
  CreateOpenApiServerRequestSchema,
  DeleteMcpServerResponseSchema,
  GetMcpServerResponseSchema,
  GetOpenApiServerRequestSchema,
  GetOpenApiServerResponseSchema,
  ListMcpServersResponseSchema,
  McpServerIconsResponseSchema,
  PreviewOpenApiRequestSchema,
  PreviewOpenApiResponseSchema,
  ReconnectMcpServerRequestSchema,
  ReconnectMcpServerResponseSchema,
  ResetMcpServerErrorsRequestSchema,
  ResetMcpServerErrorsResponseSchema,
  SetMcpServerAsideRequestSchema,
  SetMcpServerAsideResponseSchema,
  SetMcpServerIconSiteRequestSchema,
  UpdateMcpServerAnyRequestSchema,
  UpdateMcpServerResponseSchema,
  UpdateOpenApiServerRequestSchema,
} from "@repo/zod-types";
import { z } from "zod";

import {
  adminProcedure,
  type AuditActor,
  auditActor,
  protectedProcedure,
  router,
  type ServerDetailLevel,
  serverDetailLevelOf,
} from "../../trpc";
import {
  type TopologyRemovalImplementations,
  topologyRemovalProcedures,
} from "./topology-removal";

function requireImpl<T>(impl: T | undefined): T {
  if (!impl) throw new Error("Not implemented");
  return impl;
}

// Define the MCP servers router with procedure definitions
// The actual implementation will be provided by the backend
export const createMcpServersRouter = (
  // These are the implementation functions that the backend will provide
  implementations: {
    // OpenAPI to MCP builder (optional so test doubles need not provide it).
    previewOpenApi?: (
      input: z.infer<typeof PreviewOpenApiRequestSchema>,
    ) => Promise<z.infer<typeof PreviewOpenApiResponseSchema>>;
    createFromOpenApi?: (
      input: z.infer<typeof CreateOpenApiServerRequestSchema>,
      userId: string,
      actor: AuditActor,
    ) => Promise<z.infer<typeof CreateMcpServerResponseSchema>>;
    getOpenApi?: (
      input: z.infer<typeof GetOpenApiServerRequestSchema>,
      userId: string,
    ) => Promise<z.infer<typeof GetOpenApiServerResponseSchema>>;
    updateFromOpenApi?: (
      input: z.infer<typeof UpdateOpenApiServerRequestSchema>,
      userId: string,
      actor: AuditActor,
    ) => Promise<z.infer<typeof UpdateMcpServerResponseSchema>>;
    // Optional, like the builder above.
    icons?: (
      userId: string,
      detail: ServerDetailLevel,
    ) => Promise<z.infer<typeof McpServerIconsResponseSchema>>;
    setIconSite?: (
      input: z.infer<typeof SetMcpServerIconSiteRequestSchema>,
      userId: string,
      actor: AuditActor,
    ) => Promise<{ success: boolean; message?: string }>;
    // Optional, like the two above.
    setAside?: (
      input: z.infer<typeof SetMcpServerAsideRequestSchema>,
      userId: string,
      actor: AuditActor,
    ) => Promise<z.infer<typeof SetMcpServerAsideResponseSchema>>;
    create: (
      input: z.infer<typeof CreateMcpServerRequestSchema>,
      userId: string,
      actor: AuditActor,
    ) => Promise<z.infer<typeof CreateMcpServerResponseSchema>>;
    // `detail` decides how much of each server's stored connection the reply
    // carries (full for a person signed in as an administrator, names only for
    // an admin-plane key, nothing for a member). It is decided here, from the
    // verified request context (`serverDetailLevelOf`), and passed on as a
    // required argument: the implementation and the serializers have no
    // default, so a reply cannot carry a connection by omission. `create` and
    // `update` take the same decision from the actor they are given.
    list: (
      userId: string,
      detail: ServerDetailLevel,
    ) => Promise<z.infer<typeof ListMcpServersResponseSchema>>;
    // Every server regardless of owner; the caller id keeps another owner's
    // private rows redacted whatever the level, even in this admin inventory.
    listAll: (
      userId: string,
      detail: ServerDetailLevel,
    ) => Promise<z.infer<typeof ListMcpServersResponseSchema>>;
    bulkImport: (
      input: z.infer<typeof BulkImportMcpServersRequestSchema>,
      userId: string,
      actor: AuditActor,
    ) => Promise<z.infer<typeof BulkImportMcpServersResponseSchema>>;
    get: (
      input: {
        uuid: string;
      },
      userId: string,
      detail: ServerDetailLevel,
    ) => Promise<z.infer<typeof GetMcpServerResponseSchema>>;
    delete: (
      input: {
        uuid: string;
      },
      userId: string,
      actor: AuditActor,
    ) => Promise<z.infer<typeof DeleteMcpServerResponseSchema>>;
    update: (
      input: z.infer<typeof UpdateMcpServerAnyRequestSchema>,
      userId: string,
      actor: AuditActor,
    ) => Promise<z.infer<typeof UpdateMcpServerResponseSchema>>;
    // `isAdmin` decides whether a PUBLIC (unowned) server may be reconnected.
    // The impl's owner check can only compare `user_id` against the caller,
    // and a public server has none — so ownership alone cannot answer "may
    // this member drop every pooled connection to a shared server". Threaded
    // from `ctx.user.role` at the call site below, the same way `list`/`get`
    // thread theirs, rather than re-derived in the impl.
    reconnect: (
      input: z.infer<typeof ReconnectMcpServerRequestSchema>,
      userId: string,
      isAdmin: boolean,
    ) => Promise<z.infer<typeof ReconnectMcpServerResponseSchema>>;
    resetErrors: (
      input: z.infer<typeof ResetMcpServerErrorsRequestSchema>,
      actor: AuditActor,
    ) => Promise<z.infer<typeof ResetMcpServerErrorsResponseSchema>>;
  } & TopologyRemovalImplementations,
) => {
  return router({
    // Leaf-only removal by an admin or the operator key (see
    // ./topology-removal); the broad `delete` below stays human-only.
    ...topologyRemovalProcedures(implementations),

    // Protected (deliberate): members legitimately see the server inventory
    // in their dashboard, so this stays protectedProcedure. The disclosure
    // fix is redaction inside the serializer, driven by the level below —
    // admin-gating the whole list would blank the member UI instead.
    list: protectedProcedure
      .output(ListMcpServersResponseSchema)
      .query(async ({ ctx }) => {
        return await implementations.list(
          ctx.user.id,
          serverDetailLevelOf(ctx),
        );
      }),

    // Protected, like `list`: the icons of the servers it shows. Apart from it,
    // because they arrive later and `list` must not wait for them.
    icons: protectedProcedure
      .output(McpServerIconsResponseSchema)
      .query(async ({ ctx }) => {
        return await requireImpl(implementations.icons)(
          ctx.user.id,
          serverDetailLevelOf(ctx),
        );
      }),

    // Admin only: the site a server's icon is taken from. The gateway fetches
    // that address, private network included, hence the role.
    setIconSite: adminProcedure
      .input(SetMcpServerIconSiteRequestSchema)
      .output(
        z.object({ success: z.boolean(), message: z.string().optional() }),
      )
      .mutation(async ({ input, ctx }) => {
        return await requireImpl(implementations.setIconSite)(
          input,
          ctx.user.id,
          auditActor(ctx),
        );
      }),

    // Admin only: keep a server aside (configuration kept, never connected to,
    // no tool served anywhere) or put it back in service.
    setAside: adminProcedure
      .input(SetMcpServerAsideRequestSchema)
      .output(SetMcpServerAsideResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await requireImpl(implementations.setAside)(
          input,
          ctx.user.id,
          auditActor(ctx),
        );
      }),

    // Admin only: every server, whoever owns it, each row carrying its owner
    // in `user_id` (null = public). Deliberately NOT an admin branch inside
    // `list`: the platform's CI config sync matches servers by NAME over
    // `list`, and a private row owned by another user that shares a synced
    // server's name would become a match it could overwrite. `list` keeps its
    // public-plus-own result for every caller, admins included.
    listAll: adminProcedure
      .output(ListMcpServersResponseSchema)
      .query(async ({ ctx }) => {
        return await implementations.listAll(
          ctx.user.id,
          serverDetailLevelOf(ctx),
        );
      }),

    // Protected: Get single MCP server by UUID — same contract as `list`.
    get: protectedProcedure
      .input(z.object({ uuid: z.string().uuid() }))
      .output(GetMcpServerResponseSchema)
      .query(async ({ input, ctx }) => {
        return await implementations.get(
          input,
          ctx.user.id,
          serverDetailLevelOf(ctx),
        );
      }),

    // Admin only: read an OpenAPI document and list its operations.
    previewOpenApi: adminProcedure
      .input(PreviewOpenApiRequestSchema)
      .output(PreviewOpenApiResponseSchema)
      .mutation(async ({ input }) => {
        return await requireImpl(implementations.previewOpenApi)(input);
      }),

    // Admin only: create a server whose tools are the chosen operations.
    createFromOpenApi: adminProcedure
      .input(CreateOpenApiServerRequestSchema)
      .output(CreateMcpServerResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await requireImpl(implementations.createFromOpenApi)(
          input,
          ctx.user.id,
          auditActor(ctx),
        );
      }),

    // Admin only: an OpenAPI server's configuration, without its credential.
    getOpenApi: adminProcedure
      .input(GetOpenApiServerRequestSchema)
      .output(GetOpenApiServerResponseSchema)
      .query(async ({ input, ctx }) => {
        return await requireImpl(implementations.getOpenApi)(
          input,
          ctx.user.id,
        );
      }),

    // Admin only: change an OpenAPI server's operations, base URL or credential.
    updateFromOpenApi: adminProcedure
      .input(UpdateOpenApiServerRequestSchema)
      .output(UpdateMcpServerResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await requireImpl(implementations.updateFromOpenApi)(
          input,
          ctx.user.id,
          auditActor(ctx),
        );
      }),

    // Admin only: Create MCP server
    create: adminProcedure
      .input(CreateMcpServerRequestSchema)
      .output(CreateMcpServerResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await implementations.create(
          input,
          ctx.user.id,
          auditActor(ctx),
        );
      }),

    // Admin only: Bulk import MCP servers. Gated even though the brief names
    // "create/update/delete" — bulkImport is a create path, so leaving it on
    // protectedProcedure would let a member mint servers and bypass the
    // create gate entirely, defeating the control.
    bulkImport: adminProcedure
      .input(BulkImportMcpServersRequestSchema)
      .output(BulkImportMcpServersResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await implementations.bulkImport(
          input,
          ctx.user.id,
          auditActor(ctx),
        );
      }),

    // Admin only: Delete MCP server
    delete: adminProcedure
      .input(z.object({ uuid: z.string().uuid() }))
      .output(DeleteMcpServerResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await implementations.delete(
          input,
          ctx.user.id,
          auditActor(ctx),
        );
      }),

    // Admin only: Update MCP server. Two request variants: the full one every
    // caller has always used (type plus a URL or command, and the rest), and a
    // strict metadata-only one (`metadata_only: true` with a name and/or a
    // description) that carries no connection field at all. An operator-scope
    // admin-plane key may send only the second; the implementation refuses the
    // first from it.
    update: adminProcedure
      .input(UpdateMcpServerAnyRequestSchema)
      .output(UpdateMcpServerResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await implementations.update(
          input,
          ctx.user.id,
          auditActor(ctx),
        );
      }),

    // Admin only, and on the operator scope's set: clear the ERROR status of
    // one server (`serverUuid`) or of every server in ERROR. The tRPC twin of
    // the cookie-only REST route `POST /metamcp/:endpoint_name/admin/reset-errors`,
    // sharing its implementation (lib/metamcp/reset-server-errors): the status
    // change and its audit row commit together, an unknown server is
    // NOT_FOUND, and connection recovery starts only after the commit and is
    // reported apart from it. The REST route stays session-only, so an
    // admin-plane key reaches this action here and nowhere else.
    resetErrors: adminProcedure
      .input(ResetMcpServerErrorsRequestSchema)
      .output(ResetMcpServerErrorsResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await implementations.resetErrors(input, auditActor(ctx));
      }),

    // Protected (deliberate): Reconnect MCP server (drop pooled upstream
    // connection so tools re-list on next request — no gateway restart
    // required). Operational nudge, not a config mutation — do not fold into
    // the RBAC gate above: adminProcedure here would also take away a
    // non-admin owner's ability to reconnect a server they own. The public
    // (unowned) case is what needs the role, and it is decided in the impl
    // from the flag threaded below.
    reconnect: protectedProcedure
      .input(ReconnectMcpServerRequestSchema)
      .output(ReconnectMcpServerResponseSchema)
      .mutation(async ({ input, ctx }) => {
        return await implementations.reconnect(
          input,
          ctx.user.id,
          ctx.user.role === "admin",
        );
      }),
  });
};
