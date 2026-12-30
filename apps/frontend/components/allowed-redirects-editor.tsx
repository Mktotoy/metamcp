"use client";

import type { AllowedRedirect } from "@repo/zod-types";
import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/hooks/useTranslations";
import { trpc } from "@/lib/trpc";

const ROW = "flex flex-col gap-2 sm:flex-row sm:items-center";
const LABEL_WIDTH = "sm:w-48 sm:shrink-0";

/**
 * The callback list. Every field is editable in place and each change saves
 * the whole list at once; the server validates and normalizes the addresses.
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

  const mutation = trpc.frontend.oauthClients.setAllowedRedirects.useMutation({
    onSuccess: (data) => {
      utils.frontend.oauthClients.getAllowedRedirects.setData(undefined, data);
      toast.success(t("oauth-clients:redirectsSaved"), { duration: 2500 });
    },
    onError: (error) => {
      setRevision((value) => value + 1);
      toast.error(`${t("oauth-clients:redirectsSaveError")}: ${error.message}`);
    },
  });

  if (query.isError) {
    return (
      <p className="text-sm text-destructive">
        {t("oauth-clients:redirectsLoadError")}
      </p>
    );
  }
  if (!query.data) return null;

  const { source, entries, presets } = query.data;
  const busy = mutation.isPending;
  const missingPresets = presets.filter(
    (preset) => !entries.some((entry) => entry.target === preset.target),
  );

  const save = (next: AllowedRedirect[], onSaved?: () => void) =>
    mutation.mutate({ entries: next }, { onSuccess: onSaved });

  const edit = (entry: AllowedRedirect, change: Partial<AllowedRedirect>) => {
    const next = { ...entry, ...change };
    if (next.label === entry.label && next.target === entry.target) return;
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
        <p>{t("oauth-clients:redirectsHelp")}</p>
        <p>{t("oauth-clients:redirectsLocalNote")}</p>
      </div>
      {source !== "saved" && (
        <p className="rounded-md border p-3 text-sm">
          {t("oauth-clients:redirectsFromServer")}
        </p>
      )}
      {missingPresets.length > 0 && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => save([...entries, ...missingPresets])}
        >
          <Plus className="h-4 w-4 mr-2" />
          {t("oauth-clients:redirectsAddPresets")}
        </Button>
      )}

      <ul className="divide-y rounded-md border">
        {entries.length === 0 && (
          <li className="p-3 text-sm text-muted-foreground">
            {t("oauth-clients:redirectsEmpty")}
          </li>
        )}
        {entries.map((entry) => (
          <li
            key={`${entry.target}:${entry.label}:${revision}`}
            className={`${ROW} p-3`}
          >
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
