"use client";

import { toast } from "sonner";

import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/hooks/useTranslations";
import { trpc } from "@/lib/trpc";

/**
 * "Approve local applications automatically": a self-registered client with
 * local callbacks no longer waits for an administrator. The server applies it
 * to the next registration and enforces the limits the text states.
 */
export function LocalAutoApprovalSwitch() {
  const { t } = useTranslations();
  const utils = trpc.useUtils();
  const query = trpc.frontend.oauthClients.getLocalAutoApproval.useQuery();
  const mutation = trpc.frontend.oauthClients.setLocalAutoApproval.useMutation({
    onSuccess: (data) => {
      utils.frontend.oauthClients.getLocalAutoApproval.setData(undefined, data);
      toast.success(
        t(
          data.enabled
            ? "oauth-clients:localAutoApprovalOn"
            : "oauth-clients:localAutoApprovalOff",
        ),
      );
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="flex items-start justify-between gap-4 rounded-md border p-4">
      <div className="space-y-1">
        <label htmlFor="local-auto-approval" className="text-sm font-medium">
          {t("oauth-clients:localAutoApproval")}
        </label>
        <p
          id="local-auto-approval-help"
          className="text-sm text-muted-foreground"
        >
          {t("oauth-clients:localAutoApprovalHelp")}
        </p>
        {query.data?.registration_off && (
          <p className="text-sm">
            {t("oauth-clients:localAutoApprovalRegistrationOff")}
          </p>
        )}
        {query.isError && (
          <p role="alert" className="text-sm text-destructive">
            {query.error.message}
          </p>
        )}
      </div>
      <Switch
        id="local-auto-approval"
        aria-describedby="local-auto-approval-help"
        checked={query.data?.enabled ?? false}
        disabled={!query.data || mutation.isPending}
        onCheckedChange={(enabled) => mutation.mutate({ enabled })}
      />
    </div>
  );
}
