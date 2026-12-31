"use client";

import { Button } from "@/components/ui/button";
import { useTranslations } from "@/hooks/useTranslations";
import {
  SERVER_HEALTH,
  type ServerHealth,
  type ServerHealthFilter,
} from "@/lib/server-health";

/** Quick filters of the servers page: every state, with how many servers have it. */
export function ServerHealthFilterBar({
  value,
  onChange,
  states,
}: {
  value: ServerHealthFilter;
  onChange: (value: ServerHealthFilter) => void;
  states: readonly ServerHealth[];
}) {
  const { t } = useTranslations();
  const labels: Record<ServerHealthFilter, string> = {
    all: t("mcp-servers:health.all"),
    ok: t("mcp-servers:health.ok"),
    reconnect: t("mcp-servers:health.reconnect"),
    error: t("mcp-servers:health.error"),
    aside: t("mcp-servers:health.aside"),
  };
  return (
    <div
      role="group"
      aria-label={t("mcp-servers:health.filterLabel")}
      className="flex flex-wrap gap-2"
    >
      {(["all", ...SERVER_HEALTH] as const).map((state) => (
        <Button
          key={state}
          type="button"
          size="sm"
          variant={value === state ? "default" : "outline"}
          aria-pressed={value === state}
          onClick={() => onChange(state)}
        >
          {labels[state]}
          <span className="tabular-nums opacity-70">
            {state === "all"
              ? states.length
              : states.filter((one) => one === state).length}
          </span>
        </Button>
      ))}
    </div>
  );
}
