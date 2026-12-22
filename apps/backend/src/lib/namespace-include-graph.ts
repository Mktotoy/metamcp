/**
 * The pure half of namespace includes: which namespaces a change reaches, in
 * what order, and whether an include would close a loop. No database.
 */

/** `parent` includes `child`. */
export interface NamespaceIncludeEdge {
  parent: string;
  child: string;
}

export function childrenOf(
  edges: readonly NamespaceIncludeEdge[],
  uuid: string,
): string[] {
  return edges.filter((e) => e.parent === uuid).map((e) => e.child);
}

export function parentsOf(
  edges: readonly NamespaceIncludeEdge[],
  uuid: string,
): string[] {
  return edges.filter((e) => e.child === uuid).map((e) => e.parent);
}

/**
 * Every namespace that includes `uuid`, directly or through others, each one
 * after all of its own children that are in the list. Walking it in order
 * rebuilds each namespace from children that are already up to date.
 */
export function ancestorsInOrder(
  edges: readonly NamespaceIncludeEdge[],
  uuid: string,
): string[] {
  const reached = new Set<string>();
  const queue = [uuid];
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    for (const parent of parentsOf(edges, next)) {
      if (parent !== uuid && !reached.has(parent)) {
        reached.add(parent);
        queue.push(parent);
      }
    }
  }

  const ordered: string[] = [];
  const pending = [...reached].sort();
  while (pending.length > 0) {
    const ready = pending.findIndex((candidate) =>
      childrenOf(edges, candidate).every((child) => !pending.includes(child)),
    );
    // A loop cannot be stored (setIncludes refuses it under the lock). Taking
    // the first entry keeps this finite if a row was ever written by hand.
    ordered.push(...pending.splice(ready === -1 ? 0 : ready, 1));
  }
  return ordered;
}

/**
 * The first of `children` that is `parent` itself or already includes it, so
 * that including it would close a loop; undefined when there is none.
 */
export function childClosingLoop(
  edges: readonly NamespaceIncludeEdge[],
  parent: string,
  children: readonly string[],
): string | undefined {
  const above = new Set([parent, ...ancestorsInOrder(edges, parent)]);
  return children.find((child) => above.has(child));
}
