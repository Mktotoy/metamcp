/**
 * Which ownership choices the namespace forms may offer.
 *
 * The backend stores a namespace created without an owner as PUBLIC, and a
 * public namespace may only mount public servers (ownership-invariant). So the
 * forms must name the owner explicitly:
 *
 *  - a NEW namespace offers "For myself" (private: `user_id` = the signed-in
 *    user, so its private servers can be mounted) and "Everyone" (public: only
 *    public servers can be mounted). Private is the default, because it is the
 *    one that accepts the servers the administrator owns;
 *  - an existing PUBLIC namespace stays public. Its form shows a fixed
 *    "Everyone", since changing it to private is not offered here;
 *  - an existing OWNED namespace keeps both choices. Only its owner can open
 *    the edit dialog for it, so "For myself" means "leave it as it is", and
 *    "Everyone" publishes it.
 *
 * Decide from the namespace's STORED owner, never from the form value: after
 * an owner picks "Everyone" the form holds null, and deciding from that would
 * collapse the control before they can change their mind.
 */
export type NamespaceOwnershipChoice = "forMyself" | "everyone";

export const NEW_NAMESPACE_OWNERSHIP_CHOICES: NamespaceOwnershipChoice[] = [
  "forMyself",
  "everyone",
];

export function namespaceOwnershipChoices(
  storedOwner: string | null | undefined,
): NamespaceOwnershipChoice[] {
  return typeof storedOwner === "string" && storedOwner !== ""
    ? ["forMyself", "everyone"]
    : ["everyone"];
}
