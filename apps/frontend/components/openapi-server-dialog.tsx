"use client";

import { FileCode } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/hooks/useTranslations";

import { authIsComplete, OpenApiAuthFields } from "./openapi-auth-fields";
import {
  MAX_TOOLS,
  OpenApiOperationsPicker,
} from "./openapi-operations-picker";
import { useOpenApiBuilder } from "./use-openapi-builder";

/** « Depuis un Swagger » : crée un serveur MCP à partir d'un document OpenAPI. */
export function OpenApiServerDialog() {
  const { t } = useTranslations();
  const {
    previewPending,
    createPending,
    open,
    setOpen,
    specUrl,
    setSpecUrl,
    specText,
    setSpecText,
    operations,
    selected,
    setSelected,
    name,
    setName,
    baseUrl,
    setBaseUrl,
    auth,
    setAuth,
    privateToMe,
    setPrivateToMe,
    source,
    analyse,
    submit,
  } = useOpenApiBuilder();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileCode className="h-4 w-4" />
          {t("mcp-servers:openapi.button")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("mcp-servers:openapi.title")}</DialogTitle>
          <DialogDescription>
            {t("mcp-servers:openapi.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            placeholder={t("mcp-servers:openapi.specUrl")}
            value={specUrl}
            onChange={(e) => setSpecUrl(e.target.value)}
          />
          <Textarea
            placeholder={t("mcp-servers:openapi.specText")}
            rows={4}
            value={specText}
            onChange={(e) => setSpecText(e.target.value)}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={previewPending || (!source.specUrl && !source.specText)}
            onClick={analyse}
          >
            {t(
              previewPending
                ? "mcp-servers:openapi.analysing"
                : "mcp-servers:openapi.analyse",
            )}
          </Button>
          {operations && (
            <>
              <Input
                placeholder={t("mcp-servers:openapi.name")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                placeholder={t("mcp-servers:openapi.baseUrl")}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
              <OpenApiOperationsPicker
                operations={operations}
                selected={selected}
                onChange={setSelected}
              />
              <OpenApiAuthFields auth={auth} onChange={setAuth} />
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={privateToMe}
                  onCheckedChange={(v) => setPrivateToMe(v === true)}
                />
                {t("mcp-servers:openapi.private")}
              </label>
              <Button
                type="button"
                className="w-full"
                disabled={
                  createPending ||
                  selected.size === 0 ||
                  selected.size > MAX_TOOLS ||
                  !name ||
                  !baseUrl ||
                  !authIsComplete(auth)
                }
                onClick={submit}
              >
                {createPending
                  ? t("mcp-servers:openapi.creating")
                  : t("mcp-servers:openapi.create", { count: selected.size })}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
