"use client";

import { CircleCheck } from "lucide-react";
import { useState } from "react";

import { LanguageSwitcher } from "@/components/language-switcher";
import { LoopbackAddressForm } from "@/components/loopback-address-form";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useTranslations } from "@/hooks/useTranslations";
import { useUpstreamSignIn } from "@/hooks/useUpstreamSignIn";
import { Link, useParams, useSearchParams } from "@/lib/navigation";
import { trpc } from "@/lib/trpc";

/**
 * Where the link an MCP client shows for a signed-out server leads
 * (backend: lib/metamcp/reconnect-offers.ts). One thing to do, and often on a
 * phone, so it stays out of the sidebar.
 */
function Reconnect({ uuid }: { uuid: string }) {
  const { t } = useTranslations();
  const search = useSearchParams();
  const [done, setDone] = useState(search.get("done") === "1");
  const server = trpc.frontend.mcpServers.get.useQuery({ uuid });
  const signIn = useUpstreamSignIn(uuid, { returnHere: true });

  if (server.isLoading || signIn.isLoading) {
    return (
      <p className="text-center text-sm text-muted-foreground">
        {t("common:loading")}
      </p>
    );
  }
  const found = server.data?.success ? server.data.data : undefined;
  if (!found) {
    return (
      <p role="alert" className="text-center text-sm">
        {t("mcp-servers:reconnect.notFound")}
      </p>
    );
  }

  const name = found.name;
  const status = signIn.status;
  const connected =
    done ||
    Boolean(
      status?.authorized && !status.needs_reauth && !found.credentials_refused,
    );

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        {connected && (
          <CircleCheck className="mx-auto size-10 text-green-600" aria-hidden />
        )}
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          {connected ? name : t("mcp-servers:reconnect.title", { name })}
        </h1>
        <p role="status" className="text-sm text-muted-foreground">
          {t(
            done
              ? "mcp-servers:reconnect.done"
              : connected
                ? "mcp-servers:reconnect.connected"
                : "mcp-servers:reconnect.intro",
            { name },
          )}
        </p>
      </div>

      {!connected && search.get("failed") === "1" && (
        <p
          role="alert"
          className="rounded-md bg-destructive/15 p-3 text-sm text-destructive"
        >
          {t("mcp-servers:reconnect.failed")}
        </p>
      )}

      {!done && (
        <Button
          size="lg"
          className="w-full"
          variant={connected ? "outline" : "default"}
          onClick={() => signIn.start()}
          disabled={signIn.isStarting}
        >
          {t(
            connected
              ? "mcp-servers:reconnect.again"
              : "mcp-servers:reconnect.action",
          )}
        </Button>
      )}

      {signIn.awaitsAddress && !done && (
        <LoopbackAddressForm
          onSubmit={async (address) => {
            const completed = await signIn.complete(address);
            if (completed) setDone(true);
            return completed;
          }}
          disabled={signIn.isCompleting}
        />
      )}

      <p className="text-center text-sm">
        <Link
          href={`/mcp-servers/${uuid}`}
          className="text-muted-foreground underline underline-offset-4"
        >
          {t("mcp-servers:reconnect.settings")}
        </Link>
      </p>
    </div>
  );
}

export default function ReconnectPage() {
  const { uuid } = useParams<{ uuid: string }>();
  return (
    <div className="relative flex min-h-screen items-center justify-center px-4">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>
      <div className="mx-auto w-full max-w-sm">
        <Reconnect uuid={uuid} />
      </div>
    </div>
  );
}
