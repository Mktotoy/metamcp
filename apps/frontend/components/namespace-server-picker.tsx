"use client";

import { Check, Search, Server, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/hooks/useTranslations";

export interface PickerServer {
  uuid: string;
  name: string;
  type: string;
  description?: string | null;
}

interface NamespaceServerPickerProps {
  servers: PickerServer[];
  selectedUuids: string[];
  /** Servers an included namespace brings: shown checked and locked. */
  inheritedFrom?: Map<string, string>;
  loading?: boolean;
  disabled?: boolean;
  onToggle: (uuid: string) => void;
  /** Select (on = true) or clear (on = false) several servers at once. */
  onSetMany: (uuids: string[], on: boolean) => void;
}

/**
 * Searchable, bulk-selectable list of MCP servers for the namespace forms.
 * "Select all" and "Clear" act on the servers the search currently shows, so
 * a filter narrows a bulk change. Inherited servers are never changed here.
 */
export function NamespaceServerPicker({
  servers,
  selectedUuids,
  inheritedFrom = new Map(),
  loading = false,
  disabled = false,
  onToggle,
  onSetMany,
}: NamespaceServerPickerProps) {
  const { t } = useTranslations();
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const visible = servers
    .filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.description ?? "").toLowerCase().includes(q),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const changeable = visible
    .filter((s) => !inheritedFrom.has(s.uuid))
    .map((s) => s.uuid);
  const selectedCount = selectedUuids.length;

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={t("namespaces:searchServers")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-8 pr-8"
          disabled={disabled || loading}
        />
        {query && (
          <button
            type="button"
            aria-label={t("namespaces:searchServers")}
            onClick={() => setQuery("")}
            className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {t("namespaces:pickerSelectedCount", { count: selectedCount })}
        </span>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || changeable.length === 0}
            onClick={() => onSetMany(changeable, true)}
          >
            {t("namespaces:pickerSelectAllVisible", {
              count: changeable.length,
            })}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={
              disabled ||
              changeable.every((uuid) => !selectedUuids.includes(uuid))
            }
            onClick={() => onSetMany(changeable, false)}
          >
            {t("namespaces:pickerClearVisible")}
          </Button>
        </div>
      </div>

      <div className="border rounded-md p-2 h-[min(50vh,420px)] overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
            {t("namespaces:edit.loadingServers")}
          </div>
        ) : servers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <Server className="h-8 w-8 text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">
              {t("namespaces:edit.noMcpServersAvailable")}
            </p>
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <Search className="h-8 w-8 text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">
              {t("namespaces:noServersFound")}
            </p>
          </div>
        ) : (
          <div className="grid gap-1 sm:grid-cols-2">
            {visible.map((server) => {
              const inherited = inheritedFrom.has(server.uuid);
              const selected = inherited || selectedUuids.includes(server.uuid);
              return (
                <button
                  type="button"
                  key={server.uuid}
                  disabled={disabled || inherited}
                  onClick={() => onToggle(server.uuid)}
                  className={`flex items-start gap-3 p-2 rounded-md text-left transition-colors ${
                    inherited ? "cursor-not-allowed opacity-70" : ""
                  } ${
                    selected
                      ? "bg-blue-50 border border-blue-200"
                      : "border border-transparent hover:bg-gray-50"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex-shrink-0 w-4 h-4 border rounded flex items-center justify-center ${
                      selected
                        ? "bg-blue-600 border-blue-600 text-white"
                        : "border-gray-300"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2">
                      <Server className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                      <span className="text-sm font-medium break-words">
                        {server.name}
                      </span>
                      <span className="text-xs text-muted-foreground px-2 py-0.5 bg-gray-100 rounded flex-shrink-0">
                        {server.type}
                      </span>
                    </span>
                    {inherited && (
                      <span className="block text-xs text-muted-foreground">
                        {t("namespaces:includes.via", {
                          names: inheritedFrom.get(server.uuid) ?? "",
                        })}
                      </span>
                    )}
                    {server.description && (
                      <span className="block text-xs text-muted-foreground break-words">
                        {server.description}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
