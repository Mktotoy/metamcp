"use client";

import type { CatalogEntry } from "@repo/zod-types";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/hooks/useTranslations";
import { trpc } from "@/lib/trpc";

export type CatalogPick =
  | { kind: "remote"; entry: CatalogEntry }
  | { kind: "local"; entry: CatalogEntry };

interface McpCatalogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (pick: CatalogPick) => void;
}

const SEARCH_DEBOUNCE_MS = 300;

// Catalogue de serveurs MCP. Choisir une entrée ne crée rien : le formulaire
// d'ajout est pré-rempli et l'utilisateur enregistre lui-même.
export function McpCatalogDialog({
  open,
  onOpenChange,
  onPick,
}: McpCatalogDialogProps) {
  const { t } = useTranslations();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setSearch(input.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [input]);

  const query = trpc.frontend.mcpCatalog.search.useQuery(
    { search: search || undefined, limit: 50 },
    { enabled: open, staleTime: 5 * 60 * 1000 },
  );

  const data = query.data;
  const stdioAllowed = data?.success ? data.stdioAllowed : false;
  const entries = data?.success ? data.entries : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("mcp-servers:catalog.title")}</DialogTitle>
          <DialogDescription>
            {t("mcp-servers:catalog.description")}
          </DialogDescription>
        </DialogHeader>

        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("mcp-servers:catalog.searchPlaceholder")}
          aria-label={t("mcp-servers:catalog.searchPlaceholder")}
        />

        {query.isPending && (
          <p className="text-sm text-muted-foreground">
            {t("mcp-servers:catalog.loading")}
          </p>
        )}
        {(query.isError || (data && !data.success)) && (
          <p className="text-sm text-destructive">
            {t("mcp-servers:catalog.error")}
          </p>
        )}
        {data?.success && entries.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t("mcp-servers:catalog.empty")}
          </p>
        )}

        <ul className="grid gap-3 sm:grid-cols-2">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-md border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium truncate" title={entry.id}>
                  {entry.title}
                </span>
                {entry.version && (
                  <Badge variant="outline">
                    {t("mcp-servers:catalog.version", {
                      version: entry.version,
                    })}
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground line-clamp-3">
                {entry.description}
              </p>
              <div className="flex flex-wrap gap-2">
                {entry.remote && (
                  <Button
                    size="sm"
                    onClick={() => onPick({ kind: "remote", entry })}
                  >
                    {t("mcp-servers:catalog.addRemote")}
                  </Button>
                )}
                {entry.local && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!stdioAllowed}
                    onClick={() => onPick({ kind: "local", entry })}
                  >
                    {t("mcp-servers:catalog.addLocal")}
                  </Button>
                )}
              </div>
              {entry.local && (
                <p className="text-xs text-muted-foreground">
                  {stdioAllowed
                    ? t("mcp-servers:catalog.localWarning")
                    : t("mcp-servers:catalog.localDisabled")}
                </p>
              )}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
