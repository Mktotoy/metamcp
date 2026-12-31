"use client";

import { type CatalogCategory, CatalogCategoryEnum } from "@repo/zod-types";
import { Search, Store } from "lucide-react";
import { useEffect, useState } from "react";

import { McpCatalogCards } from "@/components/mcp-catalog-cards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { useTranslations } from "@/hooks/useTranslations";
import { type CatalogPick, setPendingPick } from "@/lib/mcp-catalog-prefill";
import { useRouter } from "@/lib/navigation";
import { trpc } from "@/lib/trpc";

const SEARCH_DEBOUNCE_MS = 300;
/** The registry refuses a shorter search. */
const MIN_REGISTRY_SEARCH = 3;
const PAGE_SIZE = 24;

/**
 * The services to connect: the well-known ones first, as their vendors publish
 * them, then the whole official registry, searched live.
 */
export default function CatalogPage() {
  const { t, locale } = useTranslations();
  const router = useRouter();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CatalogCategory | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setSearch(input.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [input]);

  const featured = trpc.frontend.mcpCatalog.featured.useQuery(undefined, {
    staleTime: 5 * 60 * 1000,
  });
  const registrySearch =
    search.length >= MIN_REGISTRY_SEARCH ? search : undefined;
  const registry = trpc.frontend.mcpCatalog.search.useInfiniteQuery(
    { search: registrySearch, limit: PAGE_SIZE },
    {
      staleTime: 5 * 60 * 1000,
      getNextPageParam: (page) =>
        (page.success && page.nextCursor) || undefined,
    },
  );
  const { data: servers } = trpc.frontend.mcpServers.list.useQuery();
  const existing = (servers?.data ?? []).flatMap(({ url }) => url ?? []);

  const pick = (choice: CatalogPick) => {
    setPendingPick(choice);
    router.push("/mcp-servers");
  };

  // The text the vendor publishes is in English: ours comes first.
  const services = (featured.data?.services ?? []).map((service) => ({
    ...service,
    entry: {
      ...service.entry,
      description: t(`mcp-servers:catalog.services.${service.id}`),
    },
  }));
  const term = search.toLowerCase();
  const shown = services
    .filter((service) => !category || service.category === category)
    .filter(({ entry }) =>
      `${entry.title} ${entry.description}`.toLowerCase().includes(term),
    )
    .map(({ entry }) => entry);
  const shownIds = new Set(services.map(({ entry }) => entry.id));
  const pages = (registry.data?.pages ?? []).flatMap((page) =>
    page.success
      ? [
          {
            stdioAllowed: page.stdioAllowed,
            entries: page.entries.filter(({ id }) => !shownIds.has(id)),
          },
        ]
      : [],
  );
  const registryFailed =
    registry.isError || registry.data?.pages.some((page) => !page.success);

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        icon={<Store className="h-8 w-8 text-primary" />}
        title={t("mcp-servers:catalog.title")}
        description={t("mcp-servers:catalog.description")}
      />

      <div className="relative max-w-xl">
        <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          type="search"
          className="pl-8"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("mcp-servers:catalog.searchPlaceholder")}
          aria-label={t("mcp-servers:catalog.searchPlaceholder")}
        />
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">
            {t("mcp-servers:catalog.featured")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {featured.data?.refreshedAt
              ? t("mcp-servers:catalog.refreshed", {
                  date: new Date(featured.data.refreshedAt).toLocaleString(
                    locale,
                    { dateStyle: "short", timeStyle: "short" },
                  ),
                })
              : t("mcp-servers:catalog.featuredHelp")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[null, ...CatalogCategoryEnum.options].map((value) => (
            <Button
              key={value ?? "all"}
              size="sm"
              variant={category === value ? "default" : "outline"}
              aria-pressed={category === value}
              onClick={() => setCategory(value)}
            >
              {t(`mcp-servers:catalog.categories.${value ?? "all"}`)}
            </Button>
          ))}
        </div>
        {featured.isPending && (
          <p className="text-sm text-muted-foreground">
            {t("mcp-servers:catalog.loading")}
          </p>
        )}
        {featured.isError && (
          <p className="text-sm text-destructive">
            {t("mcp-servers:catalog.error")}
          </p>
        )}
        {featured.data && shown.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t("mcp-servers:catalog.empty")}
          </p>
        )}
        <McpCatalogCards
          entries={shown}
          stdioAllowed={featured.data?.stdioAllowed ?? false}
          existing={existing}
          onPick={pick}
        />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">
            {t("mcp-servers:catalog.registry")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("mcp-servers:catalog.registryHelp")}
          </p>
        </div>
        {registry.isPending && (
          <p className="text-sm text-muted-foreground">
            {t("mcp-servers:catalog.loading")}
          </p>
        )}
        {registryFailed && (
          <p className="text-sm text-destructive">
            {t("mcp-servers:catalog.error")}
          </p>
        )}
        {registry.data &&
          !registryFailed &&
          pages.every(({ entries }) => entries.length === 0) && (
            <p className="text-sm text-muted-foreground">
              {t("mcp-servers:catalog.empty")}
            </p>
          )}
        {/* One list per page, so a new page does not ask for every icon again. */}
        {pages.map((page, index) => (
          <McpCatalogCards
            key={index}
            entries={page.entries}
            stdioAllowed={page.stdioAllowed}
            existing={existing}
            onPick={pick}
          />
        ))}
        {registry.hasNextPage && (
          <Button
            variant="outline"
            disabled={registry.isFetchingNextPage}
            onClick={() => void registry.fetchNextPage()}
          >
            {t("mcp-servers:catalog.more")}
          </Button>
        )}
      </section>
    </div>
  );
}
