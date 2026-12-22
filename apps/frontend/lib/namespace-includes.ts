import type { Namespace } from "@repo/zod-types";

type Candidate = Pick<Namespace, "uuid" | "name" | "user_id">;

/**
 * The namespaces that can be offered as includes of `self`, by name: not
 * itself, not one that already includes it (a loop), and only a public one or
 * one with the same owner. The backend judges the same rules; this keeps the
 * list free of choices it would refuse. An include already set is always
 * listed, so it can be removed.
 */
export function includableNamespaces<T extends Candidate>(
  all: readonly T[],
  self: Candidate,
  ancestors: readonly string[],
  included: readonly string[],
): T[] {
  return all
    .filter(
      (candidate) =>
        included.includes(candidate.uuid) ||
        (candidate.uuid !== self.uuid &&
          !ancestors.includes(candidate.uuid) &&
          (candidate.user_id === null || candidate.user_id === self.user_id)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The include list after one namespace is switched on or off. */
export function toggleInclude(
  included: readonly string[],
  uuid: string,
  on: boolean,
): string[] {
  const others = included.filter((entry) => entry !== uuid);
  return on ? [...others, uuid] : others;
}
