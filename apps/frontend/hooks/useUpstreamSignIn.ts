import { toast } from "sonner";

import { useTranslations } from "@/hooks/useTranslations";
import { SESSION_KEYS } from "@/lib/constants";
import { trpc } from "@/lib/trpc";

/**
 * Signs the gateway in to an upstream server: the backend does the exchange,
 * this starts it and hands back the address a loopback redirect ended on.
 */
export function useUpstreamSignIn(
  mcpServerUuid: string,
  { returnHere = false }: { returnHere?: boolean } = {},
) {
  const { t } = useTranslations();
  const status = trpc.frontend.oauth.status.useQuery({
    mcp_server_uuid: mcpServerUuid,
  });
  const starting = trpc.frontend.oauth.startAuthorization.useMutation();
  const completing = trpc.frontend.oauth.completeAuthorization.useMutation();

  // `fresh` asks the upstream for a new client registration, for when it no
  // longer recognises the stored one. The normal path reuses that one.
  const start = async (fresh = false) => {
    const res = await starting.mutateAsync({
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
    if (returnHere) {
      sessionStorage.setItem(SESSION_KEYS.RECONNECT_PAGE, mcpServerUuid);
    } else {
      sessionStorage.removeItem(SESSION_KEYS.RECONNECT_PAGE);
    }
    window.location.href = res.authorizationUrl;
  };

  /** Resolves to whether the sign-in is done. */
  const complete = async (callback: string): Promise<boolean> => {
    const res = await completing.mutateAsync({ callback: callback.trim() });
    if (!res.success) {
      toast.error(res.error);
      return false;
    }
    toast.success(t("mcp-servers:upstreamOauth.saved"));
    await status.refetch();
    return true;
  };

  return {
    status: status.data,
    isLoading: status.isLoading,
    start,
    isStarting: starting.isPending,
    complete,
    isCompleting: completing.isPending,
    awaitsAddress: Boolean(status.data?.pending && status.data.loopback),
  };
}
