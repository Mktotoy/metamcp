import type { NamespaceToolAccess } from "@repo/zod-types";

type Annotations = Record<string, unknown> | null | undefined;

export interface FilterableTool {
  uuid?: string;
  status?: string;
  serverUuid?: string;
  annotations?: Annotations;
  overrideAnnotations?: Annotations;
}

export interface ToolFilters {
  serverUuid?: string;
  access?: NamespaceToolAccess;
}

/**
 * Whether a tool passes the filters. Annotations are read as the backend's
 * bulk write reads them: the server's own, with this namespace's on top.
 */
export function matchesToolFilters(
  tool: FilterableTool,
  { serverUuid, access }: ToolFilters,
): boolean {
  if (serverUuid && tool.serverUuid !== serverUuid) return false;
  if (!access) return true;
  const declared = { ...tool.annotations, ...tool.overrideAnnotations };
  if (access === "destructive") return declared.destructiveHint === true;
  return (declared.readOnlyHint === true) === (access === "read_only");
}

/** The saved tools of a list that a switch to `status` would change. */
export function toolsToSwitch(
  tools: readonly FilterableTool[],
  status: "ACTIVE" | "INACTIVE",
): string[] {
  return tools.flatMap((tool) =>
    tool.uuid && tool.status && tool.status !== status ? [tool.uuid] : [],
  );
}
