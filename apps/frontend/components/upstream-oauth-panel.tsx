"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/hooks/useTranslations";
import { trpc } from "@/lib/trpc";

/**
 * Server-side upstream OAuth (Mktotoy fork): the backend discovers, registers,
 * exchanges and refreshes; this panel only starts it and, for upstreams that
 * accept only a loopback redirect, takes back the URL the browser landed on.
 */
export function UpstreamOAuthPanel({
  mcpServerUuid,
}: {
  mcpServerUuid: string;
}) {
  const { t, locale } = useTranslations();
  const [pasted, setPasted] = useState("");
  const status = trpc.frontend.oauth.status.useQuery({
    mcp_server_uuid: mcpServerUuid,
  });
  const start = trpc.frontend.oauth.startAuthorization.useMutation();
  const complete = trpc.frontend.oauth.completeAuthorization.useMutation();
  const s = status.data;

  // `fresh` asks the upstream for a new client registration, for when it no
  // longer recognises the stored one. The normal path reuses that one.
  const onStart = async (fresh = false) => {
    const res = await start.mutateAsync({
      mcp_server_uuid: mcpServerUuid,
      ...(fresh && { fresh_registration: true }),
    });
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    if (res.loopback) {
      // Nothing listens on the loopback address: open the consent in a new
      // tab and let the person paste the URL it ends on.
      window.open(res.authorizationUrl, "_blank", "noopener");
      await status.refetch();
      return;
    }
    window.location.href = res.authorizationUrl;
  };

  const onComplete = async () => {
    const res = await complete.mutateAsync({ callback: pasted.trim() });
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setPasted("");
    toast.success(t("mcp-servers:upstreamOauth.saved"));
    await status.refetch();
  };

  const expires = s?.expires_at
    ? new Date(s.expires_at).toLocaleString(locale)
    : null;

  return (
    <div className="space-y-2">
      <span className="text-sm font-medium text-muted-foreground">
        {t("mcp-servers:upstreamOauth.label")}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {s?.authorized && !s.needs_reauth ? (
          <Badge variant="success">
            {t("mcp-servers:upstreamOauth.authorized")}
          </Badge>
        ) : (
          <Badge variant={s?.needs_reauth ? "warning" : "secondary"}>
            {t(
              s?.needs_reauth
                ? "mcp-servers:upstreamOauth.needsReauth"
                : "mcp-servers:upstreamOauth.notAuthorized",
            )}
          </Badge>
        )}
        {s?.has_refresh_token && (
          <Badge variant="outline">
            {t("mcp-servers:upstreamOauth.autoRefresh")}
          </Badge>
        )}
        {expires && (
          <span className="text-xs text-muted-foreground">
            {t("mcp-servers:upstreamOauth.expires", { date: expires })}
          </span>
        )}
        <Button
          size="sm"
          onClick={() => onStart(false)}
          disabled={start.isPending}
        >
          {t(
            s?.authorized
              ? "mcp-servers:upstreamOauth.reauthorize"
              : "mcp-servers:upstreamOauth.authorize",
          )}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onStart(true)}
          disabled={start.isPending}
          title={t("mcp-servers:upstreamOauth.freshRegistrationHint")}
        >
          {t("mcp-servers:upstreamOauth.freshRegistration")}
        </Button>
      </div>
      {s?.pending && s.loopback && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            {t("mcp-servers:upstreamOauth.loopbackHelp")}
          </p>
          <div className="flex gap-2">
            <Input
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="http://127.0.0.1:33418/fe-oauth/callback?code=…&state=…"
            />
            <Button
              size="sm"
              onClick={onComplete}
              disabled={!pasted.trim() || complete.isPending}
            >
              {t("mcp-servers:upstreamOauth.submit")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
