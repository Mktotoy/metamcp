"use client";

import type { NamespaceWeight } from "@repo/zod-types";

import { useTranslations } from "@/hooks/useTranslations";
import { approximateTokens, heaviestEndpoint } from "@/lib/tool-weight";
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

/** One cell of the namespaces table: what a client loads on connection. */
export function NamespaceWeightCell({ weight }: { weight?: NamespaceWeight }) {
  const { t } = useTranslations();
  const tokens = useTokenLabel();
  if (!weight) return <span className="text-muted-foreground">-</span>;
  const shown = heaviestEndpoint(weight);
  if (!shown?.lean) {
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
  return (
    <div className="px-3 py-2">
      <div className="text-sm">{tokens(shown.listedChars)}</div>
      <div className="text-xs text-muted-foreground">
        {t("namespaces:weight.listed", {
          listed: shown.listedTools,
          served: weight.servedTools,
        })}
      </div>
      <div className="text-xs text-muted-foreground">
        {t("namespaces:weight.fullListing", {
          tokens: tokens(weight.servedChars),
        })}
      </div>
    </div>
  );
}

/** The detail page's panel: each endpoint, then each server, heaviest first. */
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
          {tokens(heaviestEndpoint(weight)?.listedChars ?? weight.servedChars)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground mt-1 mb-4">
        {t("namespaces:weight.help")}
      </p>
      {weight.endpoints.length > 0 && (
        <>
          <h4 className="text-sm font-medium mb-2">
            {t("namespaces:weight.perEndpoint")}
          </h4>
          <ul className="space-y-1 mb-4">
            {weight.endpoints.map((endpoint) => (
              <li
                key={endpoint.endpointUuid}
                className="flex justify-between gap-4 text-sm"
              >
                <span className="truncate">
                  {endpoint.endpointName}
                  {" · "}
                  {t(`namespaces:weight.${endpoint.lean ? "lean" : "full"}`)}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {tokens(endpoint.listedChars)}
                  {" · "}
                  {t("namespaces:weight.listed", {
                    listed: endpoint.listedTools,
                    served: weight.servedTools,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h4 className="text-sm font-medium mb-2">
        {t("namespaces:weight.perServer")}
      </h4>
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
