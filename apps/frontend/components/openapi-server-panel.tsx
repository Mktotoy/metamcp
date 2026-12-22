"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/hooks/useTranslations";

import { authIsComplete, OpenApiAuthFields } from "./openapi-auth-fields";
import {
  MAX_TOOLS,
  OpenApiOperationsPicker,
} from "./openapi-operations-picker";
import { useOpenApiEditor } from "./use-openapi-editor";

/** Vrai pour un serveur créé par « Depuis un Swagger ». */
export const isOpenApiServer = (env: Record<string, string>) =>
  "OPENAPI_ID" in env;

/** Routes, URL de base et clé d'un serveur créé depuis un Swagger. */
export function OpenApiServerPanel({ uuid }: { uuid: string }) {
  const { t } = useTranslations();
  const e = useOpenApiEditor(uuid);
  if (e.error) return <p className="text-sm text-destructive">{e.error}</p>;
  if (!e.current) return null;
  const { auth } = e.current;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-medium">
          {t("mcp-servers:openapi.document")}
        </p>
        <div className="flex gap-2">
          <Input
            aria-label={t("mcp-servers:openapi.specUrl")}
            placeholder={t("mcp-servers:openapi.specUrl")}
            value={e.specUrl}
            onChange={(ev) => e.setSpecUrl(ev.target.value)}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={e.rereading || (!e.specUrl.trim() && !e.specText.trim())}
            onClick={e.reread}
          >
            {t(
              e.rereading
                ? "mcp-servers:openapi.rereading"
                : "mcp-servers:openapi.reread",
            )}
          </Button>
        </div>
        <Textarea
          aria-label={t("mcp-servers:openapi.specTextUpdate")}
          placeholder={t("mcp-servers:openapi.specTextUpdate")}
          rows={2}
          value={e.specText}
          onChange={(ev) => e.setSpecText(ev.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          {t("mcp-servers:openapi.rereadHelp")}
        </p>
      </div>
      <OpenApiOperationsPicker
        operations={e.operations}
        selected={e.selected}
        onChange={e.setSelected}
      />
      <div className="space-y-2">
        <p className="text-sm font-medium">
          {t("mcp-servers:openapi.baseUrl")}
        </p>
        <Input
          aria-label={t("mcp-servers:openapi.baseUrl")}
          value={e.baseUrl}
          onChange={(ev) => e.setBaseUrl(ev.target.value)}
        />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">
          {t("mcp-servers:openapi.auth.label")}
        </p>
        <OpenApiAuthFields
          auth={e.auth}
          onChange={e.setAuth}
          keepLabel={
            auth
              ? t("mcp-servers:openapi.auth.keep", { name: auth.name })
              : undefined
          }
        />
      </div>
      <Button
        type="button"
        disabled={
          e.saving ||
          e.selected.size === 0 ||
          e.selected.size > MAX_TOOLS ||
          !e.baseUrl.trim() ||
          !authIsComplete(e.auth)
        }
        onClick={e.save}
      >
        {e.saving
          ? t("mcp-servers:openapi.saving")
          : t("mcp-servers:openapi.save", { count: e.selected.size })}
      </Button>
    </div>
  );
}
