import type { NamespaceToolPolicy } from "@repo/zod-types";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import {
  ancestorsInOrder,
  childClosingLoop,
  childrenOf,
  type NamespaceIncludeEdge,
  parentsOf,
} from "../../lib/namespace-include-graph";
import { db } from "../index";
import {
  mcpServersTable,
  namespaceIncludesTable,
  namespaceServerMappingsTable,
  namespacesTable,
  namespaceToolMappingsTable,
  toolsTable,
} from "../schema";
import type { DbExecutor, DbTransaction } from "./db-executor";
import { reconcileInheritedTools } from "./namespace-tool-inheritance";
import { lockMountableServers, OwnershipRefusal } from "./ownership-invariant";
import type { WriteCaller } from "./write-caller";

/**
 * Namespace includes (migration 0049): a namespace mounts every server the
 * namespaces it includes mount, at any depth.
 *
 * An inherited mount is an ordinary `namespace_server_mappings` row flagged
 * `inherited`, so every reader (filter, routing, owner rules) sees it with no
 * change. This module keeps those rows in step, inside the transaction of the
 * write that changed an included namespace:
 *
 *  - a server no direct mount covers is added when a child mounts it and
 *    removed when none does;
 *  - it goes INACTIVE (`inherited_off`) when no child has it ACTIVE and comes
 *    back when one has. One switched off by hand here stays off;
 *  - a direct mount is never touched.
 *
 * TOOLS. A tool row starts withheld if any child that mounts the server
 * withholds the tool, and its status keeps following them until someone sets
 * it by hand here (namespace-tool-inheritance). Overrides are copied once, when
 * the server arrives.
 *
 * OWNERS. A child is public, or has the same owner as its parent. A public
 * namespace therefore includes only public ones, and the mounts written here
 * satisfy ownership-invariant (the servers are judged again all the same).
 *
 * LOCKS. `metamcp.namespace.includes` (admin-plane-locks, position 5a) is taken
 * before any namespace row by every write that reads or changes includes, then
 * the namespace rows it will write in uuid order. Two such writes run one after
 * the other, so neither can miss the other's mount or close a loop with it.
 */

const NAMESPACE_INCLUDES_LOCK = "metamcp.namespace.includes";

/** A namespace whose inherited mounts changed, and the servers concerned. */
export interface AffectedNamespace {
  namespaceUuid: string;
  serverUuids: string[];
}

export interface NamespaceRef {
  uuid: string;
  name: string;
}

export interface IncludeFamily {
  edges: NamespaceIncludeEdge[];
  /** Every namespace above the one asked about, children first. */
  ancestors: string[];
}

/**
 * Take the includes lock, read the includes, and lock the namespaces above
 * `namespaceUuid` (with it and `alsoLock`) when there are any to lock.
 */
export async function lockIncludeFamily(
  tx: DbTransaction,
  namespaceUuid: string,
  alsoLock: readonly string[] = [],
): Promise<IncludeFamily> {
  const uuid = namespaceUuid.toLowerCase();
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${NAMESPACE_INCLUDES_LOCK}))`,
  );
  const edges = await tx
    .select({
      parent: namespaceIncludesTable.parent_namespace_uuid,
      child: namespaceIncludesTable.child_namespace_uuid,
    })
    .from(namespaceIncludesTable);
  const ancestors = ancestorsInOrder(edges, uuid);
  if (ancestors.length > 0 || alsoLock.length > 0) {
    await tx
      .select({ uuid: namespacesTable.uuid })
      .from(namespacesTable)
      .where(inArray(namespacesTable.uuid, [uuid, ...ancestors, ...alsoLock]))
      .orderBy(asc(namespacesTable.uuid))
      .for("update");
  }
  return { edges, ancestors };
}

/** The servers the children of a namespace mount; true when one has it ACTIVE. */
export async function serversOfChildren(
  tx: DbTransaction,
  children: readonly string[],
): Promise<Map<string, boolean>> {
  const offered = new Map<string, boolean>();
  if (children.length === 0) return offered;
  const rows = await tx
    .select({
      server: namespaceServerMappingsTable.mcp_server_uuid,
      status: namespaceServerMappingsTable.status,
    })
    .from(namespaceServerMappingsTable)
    .where(inArray(namespaceServerMappingsTable.namespace_uuid, [...children]));
  for (const row of rows) {
    offered.set(
      row.server,
      (offered.get(row.server) ?? false) || row.status === "ACTIVE",
    );
  }
  return offered;
}

/**
 * Bring the inherited mounts of each namespace in `order` in step with its
 * children. `order` lists children before their parents.
 */
export async function reconcileInheritedMounts(
  tx: DbTransaction,
  edges: readonly NamespaceIncludeEdge[],
  order: readonly string[],
  caller: WriteCaller,
): Promise<AffectedNamespace[]> {
  const affected: AffectedNamespace[] = [];
  for (const namespaceUuid of order) {
    const serverUuids = await reconcileOne(tx, edges, namespaceUuid, caller);
    if (serverUuids.length > 0) affected.push({ namespaceUuid, serverUuids });
  }
  return affected;
}

async function reconcileOne(
  tx: DbTransaction,
  edges: readonly NamespaceIncludeEdge[],
  namespaceUuid: string,
  caller: WriteCaller,
): Promise<string[]> {
  const [namespace] = await tx
    .select({
      user_id: namespacesTable.user_id,
      tool_policy: namespacesTable.tool_policy,
    })
    .from(namespacesTable)
    .where(eq(namespacesTable.uuid, namespaceUuid));
  if (!namespace) return [];

  const children = childrenOf(edges, namespaceUuid);
  const offered = await serversOfChildren(tx, children);
  const mounts = await tx
    .select()
    .from(namespaceServerMappingsTable)
    .where(eq(namespaceServerMappingsTable.namespace_uuid, namespaceUuid));
  const mounted = new Set(mounts.map((m) => m.mcp_server_uuid));

  const added = [...offered.keys()].filter((s) => !mounted.has(s)).sort();
  const inherited = mounts.filter((m) => m.inherited);
  const removed = inherited.filter((m) => !offered.has(m.mcp_server_uuid));
  const switchedOff = inherited.filter(
    (m) => offered.get(m.mcp_server_uuid) === false && m.status === "ACTIVE",
  );
  const switchedOn = inherited.filter(
    (m) => offered.get(m.mcp_server_uuid) === true && m.inherited_off,
  );

  if (added.length > 0) {
    await lockMountableServers(tx, {
      serverUuids: added,
      namespaceIsPublic: namespace.user_id === null,
    });
    await tx.insert(namespaceServerMappingsTable).values(
      added.map((server) => ({
        namespace_uuid: namespaceUuid,
        mcp_server_uuid: server,
        status: offered.get(server)
          ? ("ACTIVE" as const)
          : ("INACTIVE" as const),
        inherited: true,
        inherited_off: !offered.get(server),
      })),
    );
    await seedToolRows(
      tx,
      namespaceUuid,
      namespace.tool_policy,
      children,
      added,
    );
  }
  if (removed.length > 0) {
    await unmount(
      tx,
      namespaceUuid,
      removed.map((m) => m.mcp_server_uuid),
      caller,
    );
  }
  for (const [rows, status] of [
    [switchedOff, "INACTIVE"],
    [switchedOn, "ACTIVE"],
  ] as const) {
    if (rows.length === 0) continue;
    await tx
      .update(namespaceServerMappingsTable)
      .set({ status, inherited_off: status === "INACTIVE" })
      .where(
        inArray(
          namespaceServerMappingsTable.uuid,
          rows.map((m) => m.uuid),
        ),
      );
  }

  const retooled = await reconcileInheritedTools(
    tx,
    namespaceUuid,
    namespace.tool_policy,
    children,
  );

  return [
    ...new Set([
      ...added,
      ...[...removed, ...switchedOff, ...switchedOn].map(
        (m) => m.mcp_server_uuid,
      ),
      ...retooled,
    ]),
  ];
}

/**
 * Remove inherited mounts, and their tool rows as a direct unmount does: a
 * person's removes them, an admin-plane key's keeps them (namespaces.repo).
 */
async function unmount(
  tx: DbTransaction,
  namespaceUuid: string,
  serverUuids: string[],
  caller: WriteCaller,
): Promise<void> {
  if (caller !== "admin_plane") {
    await tx
      .delete(namespaceToolMappingsTable)
      .where(
        and(
          eq(namespaceToolMappingsTable.namespace_uuid, namespaceUuid),
          inArray(namespaceToolMappingsTable.mcp_server_uuid, serverUuids),
        ),
      );
  }
  await tx
    .delete(namespaceServerMappingsTable)
    .where(
      and(
        eq(namespaceServerMappingsTable.namespace_uuid, namespaceUuid),
        inArray(namespaceServerMappingsTable.mcp_server_uuid, serverUuids),
      ),
    );
}

/**
 * The first tool rows of servers that just arrived. A tool starts INACTIVE
 * when this namespace is an allowlist, or when any child mounting its server
 * withholds it (an INACTIVE row, or no row under an allowlist). Overrides come
 * from the first child that has some.
 */
async function seedToolRows(
  tx: DbTransaction,
  namespaceUuid: string,
  toolPolicy: NamespaceToolPolicy,
  children: readonly string[],
  serverUuids: string[],
): Promise<void> {
  const tools = await tx
    .select({ uuid: toolsTable.uuid, server: toolsTable.mcp_server_uuid })
    .from(toolsTable)
    .where(inArray(toolsTable.mcp_server_uuid, serverUuids));
  if (tools.length === 0) return;

  const sources = await tx
    .select({
      namespace: namespaceServerMappingsTable.namespace_uuid,
      server: namespaceServerMappingsTable.mcp_server_uuid,
      policy: namespacesTable.tool_policy,
    })
    .from(namespaceServerMappingsTable)
    .innerJoin(
      namespacesTable,
      eq(namespacesTable.uuid, namespaceServerMappingsTable.namespace_uuid),
    )
    .where(
      and(
        inArray(namespaceServerMappingsTable.namespace_uuid, [...children]),
        inArray(namespaceServerMappingsTable.mcp_server_uuid, serverUuids),
      ),
    )
    .orderBy(asc(namespacesTable.name), asc(namespacesTable.uuid));
  const childRows = await tx
    .select()
    .from(namespaceToolMappingsTable)
    .where(
      and(
        inArray(namespaceToolMappingsTable.namespace_uuid, [...children]),
        inArray(namespaceToolMappingsTable.mcp_server_uuid, serverUuids),
      ),
    );
  const rowOf = new Map(
    childRows.map((row) => [`${row.namespace_uuid}/${row.tool_uuid}`, row]),
  );

  const values = tools.map((tool) => {
    const views = sources
      .filter((source) => source.server === tool.server)
      .map((source) => ({
        policy: source.policy,
        row: rowOf.get(`${source.namespace}/${tool.uuid}`),
      }));
    const withheld = views.some(({ policy, row }) =>
      row ? row.status !== "ACTIVE" : policy !== "allow_all",
    );
    const overrides = views.find(
      ({ row }) =>
        row &&
        (row.override_name ??
          row.override_title ??
          row.override_description ??
          row.override_annotations) != null,
    )?.row;
    return {
      namespace_uuid: namespaceUuid,
      tool_uuid: tool.uuid,
      mcp_server_uuid: tool.server,
      status:
        toolPolicy === "allow_all" && !withheld
          ? ("ACTIVE" as const)
          : ("INACTIVE" as const),
      inherited: true,
      override_name: overrides?.override_name,
      override_title: overrides?.override_title,
      override_description: overrides?.override_description,
      override_annotations: overrides?.override_annotations,
    };
  });
  // A row an admin-plane unmount kept is reused unchanged.
  await tx
    .insert(namespaceToolMappingsTable)
    .values(values)
    .onConflictDoNothing({
      target: [
        namespaceToolMappingsTable.namespace_uuid,
        namespaceToolMappingsTable.tool_uuid,
      ],
    });
}

/**
 * An owner change must leave every include between namespaces that may share
 * servers (see OWNERS above). Call it under `lockIncludeFamily`.
 */
export async function refuseOwnerBreakingIncludes(
  tx: DbTransaction,
  edges: readonly NamespaceIncludeEdge[],
  namespaceUuid: string,
  nextOwner: string | null,
): Promise<void> {
  const children = new Set(childrenOf(edges, namespaceUuid));
  const parents = new Set(parentsOf(edges, namespaceUuid));
  if (children.size + parents.size === 0) return;
  const related = await tx
    .select({
      uuid: namespacesTable.uuid,
      user_id: namespacesTable.user_id,
    })
    .from(namespacesTable)
    .where(inArray(namespacesTable.uuid, [...children, ...parents]));
  for (const other of related) {
    const breaks = children.has(other.uuid)
      ? !mayInclude(nextOwner, other.user_id)
      : !mayInclude(other.user_id, nextOwner);
    if (breaks) {
      throw new OwnershipRefusal(
        "namespace_include_owner_mismatch",
        "The owner of this namespace cannot change while it includes, or is included in, a namespace that would no longer match. Remove the include first.",
      );
    }
  }
}

function mayInclude(
  parentOwner: string | null,
  childOwner: string | null,
): boolean {
  return childOwner === null || childOwner === parentOwner;
}

export class NamespaceIncludesRepository {
  /**
   * Make the namespaces `namespaceUuid` includes exactly `childUuids`, judged
   * on the locked rows for `callerUserId`. A refusal writes nothing.
   */
  async setIncludes(
    input: {
      namespaceUuid: string;
      childUuids: readonly string[];
      callerUserId: string;
    },
    caller: WriteCaller,
    executor?: DbExecutor,
  ): Promise<{
    name: string;
    previous: string[];
    current: string[];
    affected: AffectedNamespace[];
  }> {
    const parent = input.namespaceUuid.toLowerCase();
    const wanted = [
      ...new Set(input.childUuids.map((uuid) => uuid.toLowerCase())),
    ].sort();
    return await (executor ?? db).transaction(async (tx) => {
      const { edges, ancestors } = await lockIncludeFamily(tx, parent, [
        parent,
        ...wanted,
      ]);
      const rows = await tx
        .select({
          uuid: namespacesTable.uuid,
          name: namespacesTable.name,
          user_id: namespacesTable.user_id,
        })
        .from(namespacesTable)
        .where(inArray(namespacesTable.uuid, [parent, ...wanted]));
      const byUuid = new Map(rows.map((row) => [row.uuid, row]));
      const usable = (uuid: string) => {
        const row = byUuid.get(uuid);
        // One answer for a missing namespace and for someone else's.
        if (!row || (row.user_id && row.user_id !== input.callerUserId)) {
          throw new OwnershipRefusal(
            "namespace_not_found",
            "Selected namespace could not be found",
          );
        }
        return row;
      };
      const target = usable(parent);
      const children = wanted.map(usable);

      const looping = childClosingLoop(edges, parent, wanted);
      if (looping !== undefined) {
        throw new OwnershipRefusal(
          "namespace_include_loop",
          `Namespace "${usable(looping).name}" cannot be included here: it is this namespace or already includes it`,
        );
      }
      const mismatch = children.find(
        (child) => !mayInclude(target.user_id, child.user_id),
      );
      if (mismatch) {
        throw new OwnershipRefusal(
          "namespace_include_owner_mismatch",
          `A public namespace can only include public namespaces. Namespace "${mismatch.name}" is private`,
        );
      }

      const previous = childrenOf(edges, parent).sort();
      const dropped = previous.filter((uuid) => !wanted.includes(uuid));
      const gained = wanted.filter((uuid) => !previous.includes(uuid));
      if (dropped.length > 0) {
        await tx
          .delete(namespaceIncludesTable)
          .where(
            and(
              eq(namespaceIncludesTable.parent_namespace_uuid, parent),
              inArray(namespaceIncludesTable.child_namespace_uuid, dropped),
            ),
          );
      }
      if (gained.length > 0) {
        await tx.insert(namespaceIncludesTable).values(
          gained.map((child) => ({
            parent_namespace_uuid: parent,
            child_namespace_uuid: child,
          })),
        );
      }

      const affected = await reconcileInheritedMounts(
        tx,
        [
          ...edges.filter((e) => e.parent !== parent),
          ...wanted.map((child) => ({ parent, child })),
        ],
        [parent, ...ancestors],
        caller,
      );
      return { name: target.name, previous, current: wanted, affected };
    });
  }

  /** The includes around a namespace, limited to what the caller may list. */
  async describe(
    namespaceUuid: string,
    callerUserId: string,
  ): Promise<{
    includes: NamespaceRef[];
    includedBy: NamespaceRef[];
    ancestors: string[];
    inheritedServers: Array<{
      serverUuid: string;
      from: string[];
      offInIncluded: boolean;
    }>;
  }> {
    const uuid = namespaceUuid.toLowerCase();
    const edges = await db
      .select({
        parent: namespaceIncludesTable.parent_namespace_uuid,
        child: namespaceIncludesTable.child_namespace_uuid,
      })
      .from(namespaceIncludesTable);
    const children = childrenOf(edges, uuid);
    const parents = parentsOf(edges, uuid);
    if (children.length + parents.length === 0) {
      return {
        includes: [],
        includedBy: [],
        ancestors: [],
        inheritedServers: [],
      };
    }
    const related = (
      await db
        .select({
          uuid: namespacesTable.uuid,
          name: namespacesTable.name,
          user_id: namespacesTable.user_id,
        })
        .from(namespacesTable)
        .where(inArray(namespacesTable.uuid, [...children, ...parents]))
        .orderBy(asc(namespacesTable.name))
    ).filter((row) => row.user_id === null || row.user_id === callerUserId);
    const refs = (uuids: string[]) =>
      related
        .filter((row) => uuids.includes(row.uuid))
        .map(({ uuid: id, name }) => ({ uuid: id, name }));
    const includes = refs(children);

    const inherited = await db
      .select({
        serverUuid: namespaceServerMappingsTable.mcp_server_uuid,
        off: namespaceServerMappingsTable.inherited_off,
      })
      .from(namespaceServerMappingsTable)
      .innerJoin(
        mcpServersTable,
        eq(mcpServersTable.uuid, namespaceServerMappingsTable.mcp_server_uuid),
      )
      .where(
        and(
          eq(namespaceServerMappingsTable.namespace_uuid, uuid),
          eq(namespaceServerMappingsTable.inherited, true),
        ),
      )
      .orderBy(asc(mcpServersTable.name));
    const childMounts =
      children.length === 0
        ? []
        : await db
            .select({
              namespace: namespaceServerMappingsTable.namespace_uuid,
              server: namespaceServerMappingsTable.mcp_server_uuid,
            })
            .from(namespaceServerMappingsTable)
            .where(
              inArray(namespaceServerMappingsTable.namespace_uuid, children),
            );
    return {
      includes,
      includedBy: refs(parents),
      ancestors: ancestorsInOrder(edges, uuid),
      inheritedServers: inherited.map(({ serverUuid, off }) => ({
        serverUuid,
        from: includes
          .filter((child) =>
            childMounts.some(
              (m) => m.namespace === child.uuid && m.server === serverUuid,
            ),
          )
          .map((child) => child.name),
        offInIncluded: off,
      })),
    };
  }
}

export const namespaceIncludesRepository = new NamespaceIncludesRepository();
