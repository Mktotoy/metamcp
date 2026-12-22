"use client";

import { useMemo, useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/hooks/useTranslations";

export type OperationRow = {
  name: string;
  method: string;
  path: string;
  summary: string;
  tokens: number;
};

/** Au-delà, les modèles choisissent mal leurs outils. */
const MANY_TOOLS = 60;
/** Limite de l'API. */
export const MAX_TOOLS = 300;

/** Checklist of an OpenAPI document's operations, with a filter. */
export function OpenApiOperationsPicker({
  operations,
  selected,
  onChange,
}: {
  operations: OperationRow[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const { t, locale } = useTranslations();
  const [filter, setFilter] = useState("");
  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return operations;
    return operations.filter((o) =>
      `${o.method} ${o.path} ${o.name} ${o.summary}`.toLowerCase().includes(q),
    );
  }, [operations, filter]);
  const allVisibleSelected =
    visible.length > 0 && visible.every((o) => selected.has(o.name));

  const tokens = operations.reduce(
    (sum, o) => sum + (selected.has(o.name) ? o.tokens : 0),
    0,
  );

  const toggleAll = () => {
    const next = new Set(selected);
    for (const o of visible) {
      if (allVisibleSelected) next.delete(o.name);
      else next.add(o.name);
    }
    onChange(next);
  };
  const toggle = (name: string) => {
    const next = new Set(selected);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Input
          placeholder={t("mcp-servers:openapi.picker.filter")}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button
          type="button"
          className="text-sm underline whitespace-nowrap"
          onClick={toggleAll}
        >
          {t(
            allVisibleSelected
              ? "mcp-servers:openapi.picker.selectNone"
              : "mcp-servers:openapi.picker.selectAll",
          )}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("mcp-servers:openapi.picker.summary", {
          selected: selected.size,
          total: operations.length,
          tokens: tokens.toLocaleString(locale),
        })}
      </p>
      {selected.size > MANY_TOOLS && (
        <p className="text-xs text-destructive">
          {selected.size > MAX_TOOLS
            ? t("mcp-servers:openapi.picker.max", { max: MAX_TOOLS })
            : t("mcp-servers:openapi.picker.many")}
        </p>
      )}
      <div className="max-h-64 overflow-y-auto rounded border divide-y">
        {visible.map((o) => (
          <label
            key={o.name}
            className="flex items-start gap-2 p-2 text-sm cursor-pointer"
          >
            <Checkbox
              checked={selected.has(o.name)}
              onCheckedChange={() => toggle(o.name)}
              className="mt-0.5"
            />
            <span className="min-w-0">
              <span className="font-mono text-xs font-semibold">
                {o.method}
              </span>{" "}
              <span className="font-mono text-xs break-all">{o.path}</span>
              {o.summary && (
                <span className="block text-xs text-muted-foreground truncate">
                  {o.summary}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
