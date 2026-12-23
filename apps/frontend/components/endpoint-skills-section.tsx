"use client";

import type { EndpointSkills, SetEndpointSkillsRequest } from "@repo/zod-types";
import { SkillsDirectorySchema } from "@repo/zod-types";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/hooks/useTranslations";
import { authClient } from "@/lib/auth-client";
import { swallowEnter } from "@/lib/endpoint-presentation-form";
import { trpc } from "@/lib/trpc";

type Translate = (key: string) => string;

/** The fields, driven by props only so a test can render every state. */
export function EndpointSkillsForm({
  t,
  stored,
  saving,
  onSave,
}: {
  t: Translate;
  stored: EndpointSkills;
  saving: boolean;
  onSave: (request: SetEndpointSkillsRequest) => void;
}) {
  const [enabled, setEnabled] = useState(stored.enabled);
  const [directory, setDirectory] = useState(stored.directory ?? "");
  useEffect(() => {
    setEnabled(stored.enabled);
    setDirectory(stored.directory ?? "");
  }, [stored.enabled, stored.directory]);

  const path = directory.trim();
  const valid = path === "" || SkillsDirectorySchema.safeParse(path).success;
  const dirty = enabled !== stored.enabled || path !== (stored.directory ?? "");
  const canSave = dirty && valid && !(enabled && path === "") && !saving;

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {t("endpoints:skills.description")}
      </p>
      {!stored.root_configured && (
        <p className="text-sm text-yellow-800 dark:text-yellow-200">
          {t("endpoints:skills.rootMissing")}
        </p>
      )}
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium" htmlFor="endpoint-skills-on">
          {t("endpoints:skills.enable")}
        </label>
        <Switch
          id="endpoint-skills-on"
          checked={enabled}
          onCheckedChange={setEnabled}
          // Turning off stays possible when the root is gone.
          disabled={saving || (!stored.root_configured && !enabled)}
        />
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium" htmlFor="endpoint-skills-dir">
          {t("endpoints:skills.directory")}
        </label>
        <Input
          id="endpoint-skills-dir"
          value={directory}
          placeholder="team/skills"
          onChange={(event) => setDirectory(event.target.value)}
          onKeyDown={swallowEnter}
          disabled={saving}
        />
        <p
          className={`text-xs ${valid ? "text-muted-foreground" : "text-destructive"}`}
        >
          {t(
            `endpoints:skills.${valid ? "directoryHelp" : "directoryInvalid"}`,
          )}
        </p>
      </div>
      {stored.skills.length > 0 && (
        <p className="text-xs">
          {t("endpoints:skills.served")} {stored.skills.join(", ")}
        </p>
      )}
      {stored.problems.map((problem) => (
        <p key={problem} className="text-xs text-destructive">
          {problem}
        </p>
      ))}
      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          disabled={!canSave}
          onClick={() =>
            onSave({
              endpoint_uuid: stored.endpoint_uuid,
              enabled,
              directory: path === "" ? null : path,
            })
          }
        >
          {t("endpoints:skills.save")}
        </Button>
      </div>
    </div>
  );
}

/**
 * The Skills panel on the endpoint edit dialog (migration 0052). Its own read
 * and write, administrators only, like the Presentation panel beside it. The
 * backend is the boundary; hiding the panel is presentation.
 */
export function EndpointSkillsSection({
  endpointUuid,
}: {
  endpointUuid: string;
}) {
  const { t } = useTranslations();
  const utils = trpc.useUtils();
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    authClient
      .getSession()
      .then((session) => {
        const user = session?.data?.user as { role?: string } | undefined;
        setIsAdmin(user?.role === "admin");
      })
      .catch(() => setIsAdmin(false));
  }, []);

  const query = trpc.frontend.endpointSkills.get.useQuery(
    { endpoint_uuid: endpointUuid },
    { enabled: isAdmin },
  );
  const save = trpc.frontend.endpointSkills.set.useMutation({
    onSuccess: (answer) => {
      if (!answer.success) {
        toast.error(answer.message || t("endpoints:skills.saveFailed"));
        return;
      }
      utils.frontend.endpointSkills.get.invalidate({
        endpoint_uuid: endpointUuid,
      });
      toast.success(t("endpoints:skills.saved"));
    },
    onError: (error) =>
      toast.error(`${t("endpoints:skills.saveFailed")}: ${error.message}`),
  });

  if (!isAdmin) return null;
  // Never offer Save over settings that could not be read.
  const stored =
    !query.isError && query.data?.success ? query.data.data : undefined;

  return (
    <div className="space-y-3 border-t pt-4">
      <h4 className="text-sm font-medium">{t("endpoints:skills.title")}</h4>
      {stored ? (
        <EndpointSkillsForm
          t={t}
          stored={stored}
          saving={save.isPending}
          onSave={(request) => save.mutate(request)}
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          {query.isPending
            ? t("endpoints:skills.loading")
            : query.data?.message || t("endpoints:skills.loadFailed")}
        </p>
      )}
    </div>
  );
}
