import { toast } from "sonner";

import { useTranslations } from "@/hooks/useTranslations";
import { trpc } from "@/lib/trpc";

/** Sets a server aside or puts it back in service, and says how it went. */
export function useSetServerAside() {
  const { t } = useTranslations();
  const utils = trpc.useUtils();
  const failed = (description?: string) =>
    toast.error(t("mcp-servers:aside.failed"), { description });
  const mutation = trpc.frontend.mcpServers.setAside.useMutation({
    onSuccess: (result, { aside }) => {
      if (!result.success) return failed(result.message);
      toast.success(
        t(aside ? "mcp-servers:aside.done" : "mcp-servers:aside.undone"),
      );
      utils.frontend.mcpServers.invalidate();
      utils.frontend.namespaces.invalidate();
    },
    onError: (error) => failed(error.message),
  });
  return {
    setAside: (uuid: string, aside: boolean) =>
      mutation.mutate({ uuid, aside }),
    isPending: mutation.isPending,
  };
}
