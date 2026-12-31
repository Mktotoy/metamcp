import { trpc } from "@/lib/trpc";

/** The gateway fetches icons in the background: ask again until it is done. */
const whilePending = {
  retry: false,
  staleTime: 5 * 60 * 1000,
  refetchInterval: (query: { state: { data?: { pending: boolean } } }) =>
    query.state.data?.pending ? 2000 : (false as const),
};

/** Icons of the servers the caller sees, by server uuid. */
export function useServerIcons() {
  const { data } = trpc.frontend.mcpServers.icons.useQuery(
    undefined,
    whilePending,
  );
  return { icons: data?.icons ?? {}, sites: data?.sites ?? {} };
}

/** Icons of catalogue entries, by entry id. */
export function useCatalogIcons(ids: string[]): Record<string, string> {
  const { data } = trpc.frontend.mcpCatalog.icons.useQuery(
    { ids },
    { ...whilePending, enabled: ids.length > 0 },
  );
  return data?.icons ?? {};
}
