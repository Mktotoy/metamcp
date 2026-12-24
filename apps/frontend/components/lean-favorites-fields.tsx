"use client";

import {
  FAVORITE_COUNT_MAX,
  PINNED_TOOLS_MAX,
  PinnedToolNameSchema,
} from "@repo/zod-types";
import { X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Translate = (
  key: string,
  params?: Record<string, string | number>,
) => string;

/** The name an endpoint lists a tool under, before any override. */
export function listedToolName(serverName: string, toolName: string): string {
  return `${serverName.replace(/[^a-zA-Z0-9_-]/g, "")}__${toolName}`;
}

/** Which tools a lean endpoint lists directly: the most used, and pinned ones. */
export function LeanFavoritesFields({
  t,
  count,
  pinned,
  toolNames,
  disabled,
  onChange,
}: {
  t: Translate;
  count: number;
  pinned: string[];
  toolNames: string[];
  disabled: boolean;
  onChange: (count: number, pinned: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const name = draft.trim();
  const full = pinned.length >= PINNED_TOOLS_MAX;
  const canAdd =
    !full &&
    !pinned.includes(name) &&
    PinnedToolNameSchema.safeParse(name).success;
  const add = () => {
    if (!canAdd) return;
    onChange(count, [...pinned, name]);
    setDraft("");
  };

  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="space-y-1">
        <label className="text-sm font-medium" htmlFor="lean-favorite-count">
          {t("endpoints:presentation.favoritesLabel")}
        </label>
        <Input
          id="lean-favorite-count"
          type="number"
          min={0}
          max={FAVORITE_COUNT_MAX}
          value={count}
          disabled={disabled}
          onChange={(event) => {
            const next = Math.trunc(Number(event.target.value) || 0);
            onChange(Math.min(FAVORITE_COUNT_MAX, Math.max(0, next)), pinned);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
        />
        <p className="text-xs text-muted-foreground">
          {t("endpoints:presentation.favoritesHelp")}
        </p>
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium" htmlFor="lean-pinned-tool">
          {t("endpoints:presentation.pinnedLabel")}
        </label>
        {pinned.map((tool) => (
          <div key={tool} className="flex items-center justify-between gap-2">
            <span className="break-all font-mono text-xs">{tool}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              aria-label={t("endpoints:presentation.unpin", { tool })}
              onClick={() =>
                onChange(
                  count,
                  pinned.filter((other) => other !== tool),
                )
              }
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Input
            id="lean-pinned-tool"
            list="lean-pinned-tool-names"
            value={draft}
            placeholder="server__tool"
            disabled={disabled || full}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              add();
            }}
          />
          <datalist id="lean-pinned-tool-names">
            {toolNames
              .filter((tool) => !pinned.includes(tool))
              .map((tool) => (
                <option key={tool} value={tool} />
              ))}
          </datalist>
          <Button
            type="button"
            variant="outline"
            disabled={disabled || !canAdd}
            onClick={add}
          >
            {t("endpoints:presentation.pin")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("endpoints:presentation.pinnedHelp", { max: PINNED_TOOLS_MAX })}
        </p>
      </div>
    </div>
  );
}
