"use client";

import { NamespaceToolAccess, NamespaceToolAccessEnum } from "@repo/zod-types";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslations } from "@/hooks/useTranslations";
import {
  type FilterableTool,
  type ToolFilters,
  toolsToSwitch,
} from "@/lib/namespace-tool-filter";
import { trpc } from "@/lib/trpc";

const ALL = "all";

interface NamespaceToolsBulkBarProps {
  namespaceUuid: string;
  servers: Array<{ uuid: string; name: string }>;
  /** The tools the search and the filters leave on screen. */
  visibleTools: FilterableTool[];
  filters: ToolFilters;
  onFiltersChange: (filters: ToolFilters) => void;
  disabled?: boolean;
}

/** Filters by server and access, and one click to switch every tool shown. */
export function NamespaceToolsBulkBar({
  namespaceUuid,
  servers,
  visibleTools,
  filters,
  onFiltersChange,
  disabled = false,
}: NamespaceToolsBulkBarProps) {
  const { t } = useTranslations();
  const utils = trpc.useUtils();
  const key = (name: string) => `namespaces:enhancedToolsTable.bulk.${name}`;

  const bulkMutation =
    trpc.frontend.namespaces.bulkUpdateToolStatus.useMutation({
      onSuccess: (response, sent) => {
        if (!response.success) {
          toast.error(t(key("failed")), { description: response.message });
          return;
        }
        utils.frontend.namespaces.getTools.invalidate({ namespaceUuid });
        utils.frontend.namespaces.listWeights.invalidate();
        const turnedOff = sent.status === "INACTIVE";
        toast.success(
          t(key(turnedOff ? "disabled" : "enabled"), {
            count: response.changed ?? 0,
          }),
          {
            action: {
              label: t(key("undo")),
              onClick: () =>
                bulkMutation.mutate({
                  ...sent,
                  status: turnedOff ? "ACTIVE" : "INACTIVE",
                }),
            },
          },
        );
      },
      onError: (error) => {
        toast.error(t(key("failed")), { description: error.message });
      },
    });

  const switchButton = (status: "ACTIVE" | "INACTIVE", label: string) => {
    const toolUuids = toolsToSwitch(visibleTools, status);
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={disabled || bulkMutation.isPending || toolUuids.length === 0}
        onClick={() =>
          bulkMutation.mutate({ namespaceUuid, status, toolUuids })
        }
      >
        {t(key(label), { count: toolUuids.length })}
      </Button>
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-2 px-2">
      <Select
        value={filters.serverUuid ?? ALL}
        onValueChange={(value) =>
          onFiltersChange({
            ...filters,
            serverUuid: value === ALL ? undefined : value,
          })
        }
      >
        <SelectTrigger className="w-[200px]" aria-label={t(key("server"))}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{t(key("allServers"))}</SelectItem>
          {servers.map((server) => (
            <SelectItem key={server.uuid} value={server.uuid}>
              {server.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={filters.access ?? ALL}
        onValueChange={(value) =>
          onFiltersChange({
            ...filters,
            access: value === ALL ? undefined : (value as NamespaceToolAccess),
          })
        }
      >
        <SelectTrigger className="w-[240px]" aria-label={t(key("access"))}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{t(key("allAccess"))}</SelectItem>
          {NamespaceToolAccessEnum.options.map((access) => (
            <SelectItem key={access} value={access}>
              {t(key(access))}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex items-center gap-2 sm:ml-auto">
        {switchButton("INACTIVE", "disable")}
        {switchButton("ACTIVE", "enable")}
      </div>
    </div>
  );
}
