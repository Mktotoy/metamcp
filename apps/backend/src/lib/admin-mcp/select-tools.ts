import type { NamespaceTool, NamespaceToolAccess } from "@repo/zod-types";

export interface ToolSelection {
  server_uuid?: string;
  name_includes?: string;
  access?: NamespaceToolAccess;
}

/** A tool's own annotations with the namespace's overrides on top. */
export const effectiveAnnotations = (tool: NamespaceTool) => ({
  ...tool.annotations,
  ...tool.overrideAnnotations,
});

/**
 * The tools a selection picks, by the rules of the bulk write
 * (namespace-tool-bulk.repo), so what `list_tools` shows is what
 * `set_tools_status` changes with the same arguments.
 */
export function selectTools<T extends NamespaceTool>(
  tools: readonly T[],
  { server_uuid, name_includes, access }: ToolSelection,
): T[] {
  const name = name_includes?.trim().toLowerCase();
  return tools.filter((tool) => {
    if (server_uuid && tool.serverUuid !== server_uuid) return false;
    if (name && !tool.name.toLowerCase().includes(name)) return false;
    if (!access) return true;
    const declared = effectiveAnnotations(tool);
    if (access === "destructive") return declared.destructiveHint === true;
    return (declared.readOnlyHint === true) === (access === "read_only");
  });
}
