"use client";

import { LoopbackAddressForm } from "@/components/loopback-address-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/hooks/useTranslations";
import { useUpstreamSignIn } from "@/hooks/useUpstreamSignIn";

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
  const signIn = useUpstreamSignIn(mcpServerUuid);
  const s = signIn.status;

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
          onClick={() => signIn.start()}
          disabled={signIn.isStarting}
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
          onClick={() => signIn.start(true)}
          disabled={signIn.isStarting}
          title={t("mcp-servers:upstreamOauth.freshRegistrationHint")}
        >
          {t("mcp-servers:upstreamOauth.freshRegistration")}
        </Button>
      </div>
      {signIn.awaitsAddress && (
        <LoopbackAddressForm
          onSubmit={signIn.complete}
          disabled={signIn.isCompleting}
        />
      )}
    </div>
  );
}
