"use client";

import type { NamespaceWeight } from "@repo/zod-types";

import { useTranslations } from "@/hooks/useTranslations";
import { approximateTokens } from "@/lib/tool-weight";
import { trpc } from "@/lib/trpc";

/** The weight of every namespace the caller can list, by namespace uuid. */
export function useNamespaceWeights(): Map<string, NamespaceWeight> {
  const { data } = trpc.frontend.namespaces.listWeights.useQuery();
  return new Map(
    (data?.success ? data.data : []).map((w) => [w.namespaceUuid, w]),
  );
}

function useTokenLabel() {
  const { t } = useTranslations();
  return (chars: number) =>
    t("namespaces:weight.tokens", {
      count: approximateTokens(chars).toLocaleString(),
    });
}

/** One line for the namespaces table. */
export function NamespaceWeightCell({ weight }: { weight?: NamespaceWeight }) {
  const { t } = useTranslations();
  const tokens = useTokenLabel();
  if (!weight) return <span className="text-muted-foreground">-</span>;
  return (
    <div className="px-3 py-2">
      <div className="text-sm">{tokens(weight.servedChars)}</div>
      <div className="text-xs text-muted-foreground">
        {t("namespaces:weight.served", {
          served: weight.servedTools,
          total: weight.tools,
        })}
      </div>
    </div>
  );
}

/** The detail page's panel: the total, then each server, heaviest first. */
export function NamespaceWeightPanel({
  namespaceUuid,
}: {
  namespaceUuid: string;
}) {
  const { t } = useTranslations();
  const tokens = useTokenLabel();
  const weight = useNamespaceWeights().get(namespaceUuid);
  if (!weight) return null;
  return (
    <div className="rounded-lg border p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {t("namespaces:weight.title")}
        </h3>
        <span className="text-sm font-medium">
          {tokens(weight.servedChars)}
          {" · "}
          {t("namespaces:weight.served", {
            served: weight.servedTools,
            total: weight.tools,
          })}
        </span>
      </div>
      <p className="text-xs text-muted-foreground mt-1 mb-4">
        {t("namespaces:weight.help")}
      </p>
      <ul className="space-y-2">
        {weight.servers.map((server) => {
          const share =
            weight.servedChars === 0
              ? 0
              : (server.servedChars / weight.servedChars) * 100;
          return (
            <li key={server.serverUuid}>
              <div className="flex justify-between gap-4 text-sm">
                <span className="truncate">{server.serverName}</span>
                <span className="shrink-0 text-muted-foreground">
                  {tokens(server.servedChars)}
                  {" · "}
                  {t("namespaces:weight.served", {
                    served: server.servedTools,
                    total: server.tools,
                  })}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded bg-muted">
                <div
                  className="h-1.5 rounded bg-primary"
                  style={{ width: `${share}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
