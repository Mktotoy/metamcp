"use client";

import type {
  AllowedRedirect,
  AllowedRedirectsResponseSchema,
} from "@repo/zod-types";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import type { z } from "zod";

import { ServiceLogo } from "@/components/service-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/hooks/useTranslations";
import { platformLogo } from "@/lib/platform-logos";
import { trpc } from "@/lib/trpc";

type AllowedRedirectsResponse = z.infer<typeof AllowedRedirectsResponseSchema>;

const ROW = "flex flex-col gap-2 sm:flex-row sm:items-center";
const LABEL_WIDTH = "sm:w-48 sm:shrink-0";

/**
 * The known platforms, each behind one switch, then the addresses added by
 * hand. Those are editable in place, and each change saves the whole list at
 * once; the server validates and normalizes the addresses.
 */
export function AllowedRedirectsEditor() {
  const { t } = useTranslations();
  const utils = trpc.useUtils();
  const query = trpc.frontend.oauthClients.getAllowedRedirects.useQuery();
  const [draft, setDraft] = useState<AllowedRedirect>({
    label: "",
    target: "",
  });
  // Bumped when a save fails, so the uncontrolled fields show the stored value.
  const [revision, setRevision] = useState(0);

  const onSettled = {
    onSuccess: (data: AllowedRedirectsResponse) => {
      utils.frontend.oauthClients.getAllowedRedirects.setData(undefined, data);
      toast.success(t("oauth-clients:redirectsSaved"), { duration: 2500 });
    },
    onError: (error: { message: string }) => {
      setRevision((value) => value + 1);
      toast.error(`${t("oauth-clients:redirectsSaveError")}: ${error.message}`);
    },
  };
  const mutation =
    trpc.frontend.oauthClients.setAllowedRedirects.useMutation(onSettled);
  const platformMutation =
    trpc.frontend.oauthClients.setRedirectPlatform.useMutation(onSettled);

  if (query.isError) {
    return (
      <p className="text-sm text-destructive">
        {t("oauth-clients:redirectsLoadError")}
      </p>
    );
  }
  if (!query.data) return null;

  const { source, entries, platforms } = query.data;
  const busy = mutation.isPending || platformMutation.isPending;
  // The rest is already shown by its platform.
  const known = new Set(platforms.flatMap((platform) => platform.targets));
  const custom = entries.filter((entry) => !known.has(entry.target));

  const save = (next: AllowedRedirect[], onSaved?: () => void) =>
    mutation.mutate({ entries: next }, { onSuccess: onSaved });

  const edit = (entry: AllowedRedirect, change: Partial<AllowedRedirect>) => {
    const next = { ...entry, ...change };
    if (
      next.label === entry.label &&
      next.target === entry.target &&
      next.enabled === entry.enabled
    ) {
      return;
    }
    if (!next.target) {
      // An emptied address is not a removal: put the stored one back.
      setRevision((value) => value + 1);
      return;
    }
    save(entries.map((item) => (item === entry ? next : item)));
  };

  const add = (event: FormEvent) => {
    event.preventDefault();
    const target = draft.target.trim();
    if (!target) return;
    save([...entries, { label: draft.label.trim(), target }], () =>
      setDraft({ label: "", target: "" }),
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>{t("oauth-clients:redirectsLocalNote")}</p>
      </div>
      {source !== "saved" && (
        <p className="rounded-md border p-3 text-sm">
          {t("oauth-clients:redirectsFromServer")}
        </p>
      )}

      <h2 className="text-lg font-semibold">
        {t("oauth-clients:redirectsPlatforms")}
      </h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {platforms.map((platform) => (
          <li
            key={platform.id}
            className="flex items-start gap-3 rounded-md border p-3"
          >
            <ServiceLogo name={platform.name} src={platformLogo(platform.id)} />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={platform.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                >
                  {platform.name}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                {platform.state === "partial" && (
                  <Badge variant="warning">
                    {t("oauth-clients:redirectsPartial")}
                  </Badge>
                )}
                {!platform.official && (
                  <Badge
                    variant="outline"
                    title={t("oauth-clients:redirectsUnofficialHint")}
                  >
                    {t("oauth-clients:redirectsUnofficial")}
                  </Badge>
                )}
              </div>
              {platform.targets.map((target) => (
                <p
                  key={target}
                  className="break-all font-mono text-xs text-muted-foreground"
                >
                  {target}
                </p>
              ))}
            </div>
            <Switch
              checked={platform.state !== "off"}
              disabled={busy}
              aria-label={t("oauth-clients:redirectsAllow", {
                name: platform.name,
              })}
              onCheckedChange={(enabled) =>
                platformMutation.mutate({ id: platform.id, enabled })
              }
            />
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {t("oauth-clients:redirectsUnofficialHint")}
      </p>

      <h2 className="pt-2 text-lg font-semibold">
        {t("oauth-clients:redirectsCustom")}
      </h2>
      <p className="text-sm text-muted-foreground">
        {t("oauth-clients:redirectsCustomHelp")}
      </p>
      <ul className="divide-y rounded-md border">
        {custom.length === 0 && (
          <li className="p-3 text-sm text-muted-foreground">
            {t("oauth-clients:redirectsEmpty")}
          </li>
        )}
        {custom.map((entry) => (
          <li
            key={`${entry.target}:${entry.label}:${revision}`}
            className={`${ROW} p-3`}
          >
            <Switch
              checked={entry.enabled !== false}
              disabled={busy}
              aria-label={t("oauth-clients:redirectsAllow", {
                name: entry.label || entry.target,
              })}
              onCheckedChange={(enabled) => edit(entry, { enabled })}
            />
            <Input
              aria-label={t("oauth-clients:redirectsLabel")}
              placeholder={t("oauth-clients:redirectsLabel")}
              className={LABEL_WIDTH}
              maxLength={60}
              defaultValue={entry.label}
              disabled={busy}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              onBlur={(e) => edit(entry, { label: e.target.value.trim() })}
            />
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Input
                aria-label={t("oauth-clients:redirectsTarget")}
                className="font-mono text-xs"
                maxLength={512}
                defaultValue={entry.target}
                disabled={busy}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                onBlur={(e) => edit(entry, { target: e.target.value.trim() })}
              />
              <Button
                variant="ghost"
                size="icon"
                disabled={busy}
                aria-label={t("oauth-clients:redirectsRemove", {
                  target: entry.target,
                })}
                onClick={() => save(entries.filter((item) => item !== entry))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className={ROW}>
        <Input
          aria-label={t("oauth-clients:redirectsLabel")}
          placeholder={t("oauth-clients:redirectsLabel")}
          className={LABEL_WIDTH}
          maxLength={60}
          value={draft.label}
          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
        />
        <Input
          aria-label={t("oauth-clients:redirectsTarget")}
          placeholder="https://example.com/oauth/callback"
          className="font-mono text-xs"
          maxLength={512}
          value={draft.target}
          onChange={(e) => setDraft({ ...draft, target: e.target.value })}
        />
        <Button type="submit" disabled={busy || !draft.target.trim()}>
          <Plus className="h-4 w-4 mr-2" />
          {t("oauth-clients:redirectsAdd")}
        </Button>
      </form>
    </div>
  );
}
