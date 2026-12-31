"use client";

import type { CatalogEntry } from "@repo/zod-types";
import { Check, ExternalLink } from "lucide-react";

import { ServiceLogo } from "@/components/service-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCatalogIcons } from "@/hooks/useServiceIcons";
import { useTranslations } from "@/hooks/useTranslations";
import { type CatalogPick, sameServer } from "@/lib/mcp-catalog-prefill";

interface McpCatalogCardsProps {
  entries: CatalogEntry[];
  stdioAllowed: boolean;
  /** Addresses of the servers already on the gateway. */
  existing: readonly string[];
  onPick: (pick: CatalogPick) => void;
}

/** One card per service. Picking one creates nothing: it fills the add form. */
export function McpCatalogCards({
  entries,
  stdioAllowed,
  existing,
  onPick,
}: McpCatalogCardsProps) {
  const { t, locale } = useTranslations();
  const icons = useCatalogIcons(entries.map(({ id }) => id));

  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {entries.map((entry) => {
        const { remote, local } = entry;
        const added =
          remote !== null &&
          existing.some((url) => sameServer(url, remote.url));
        return (
          <li
            key={entry.id}
            className="flex min-w-0 flex-col gap-2 rounded-md border p-3"
          >
            <div className="flex items-start gap-3">
              <ServiceLogo name={entry.title} src={icons[entry.id]} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium" title={entry.title}>
                    {entry.title}
                  </span>
                  {entry.websiteUrl && (
                    <a
                      href={entry.websiteUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t("mcp-servers:catalog.website", {
                        name: entry.title,
                      })}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
                {/* What tells a vendor's own server from a look-alike. */}
                <p
                  className="truncate text-xs text-muted-foreground"
                  title={remote?.url ?? local?.packageLabel}
                >
                  {remote?.url ?? local?.packageLabel}
                </p>
              </div>
              {added && (
                <Badge variant="success">
                  <Check className="h-3 w-3" />
                  {t("mcp-servers:catalog.added")}
                </Badge>
              )}
            </div>
            <p className="line-clamp-3 text-sm text-muted-foreground">
              {entry.description}
            </p>
            {entry.updatedAt && (
              <p className="text-xs text-muted-foreground">
                {t("mcp-servers:catalog.updated", {
                  version: entry.version,
                  date: new Date(entry.updatedAt).toLocaleDateString(locale),
                })}
              </p>
            )}
            <div className="mt-auto flex flex-wrap gap-2 pt-1">
              {remote && (
                <Button
                  size="sm"
                  variant={added ? "outline" : "default"}
                  onClick={() => onPick({ kind: "remote", entry })}
                >
                  {t("mcp-servers:catalog.addRemote")}
                </Button>
              )}
              {local && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!stdioAllowed}
                  title={t(
                    stdioAllowed
                      ? "mcp-servers:catalog.localWarning"
                      : "mcp-servers:catalog.localDisabled",
                  )}
                  onClick={() => onPick({ kind: "local", entry })}
                >
                  {t("mcp-servers:catalog.addLocal")}
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
