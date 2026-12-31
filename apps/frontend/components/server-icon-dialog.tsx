"use client";

import type { McpServer } from "@repo/zod-types";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/hooks/useTranslations";
import { trpc } from "@/lib/trpc";

interface ServerIconDialogProps {
  server: McpServer;
  /** The site chosen earlier, if any. */
  site?: string;
  onClose: () => void;
}

/** Choose the site a server's icon is taken from. Empty: found on its own. */
export function ServerIconDialog({
  server,
  site = "",
  onClose,
}: ServerIconDialogProps) {
  const { t } = useTranslations();
  const utils = trpc.useUtils();
  const [value, setValue] = useState(site);
  const mutation = trpc.frontend.mcpServers.setIconSite.useMutation({
    onSuccess: (result) => {
      if (!result.success) {
        toast.error(t("mcp-servers:icon.error"));
        return;
      }
      void utils.frontend.mcpServers.icons.invalidate();
      toast.success(t("mcp-servers:icon.saved"));
      onClose();
    },
    onError: () => toast.error(t("mcp-servers:icon.error")),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const typed = value.trim();
    mutation.mutate({
      uuid: server.uuid,
      site:
        typed && !typed.includes("://") ? `https://${typed}` : typed || null,
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {t("mcp-servers:icon.title", { name: server.name })}
            </DialogTitle>
            <DialogDescription>{t("mcp-servers:icon.help")}</DialogDescription>
          </DialogHeader>
          <Input
            aria-label={t("mcp-servers:icon.site")}
            placeholder="https://example.com"
            inputMode="url"
            maxLength={512}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common:cancel")}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {t("common:save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
