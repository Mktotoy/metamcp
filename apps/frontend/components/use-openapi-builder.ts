"use client";

import { useState } from "react";
import { toast } from "sonner";

import { useTranslations } from "@/hooks/useTranslations";
import { trpc } from "@/lib/trpc";

import { authPayload, type AuthState, NO_AUTH } from "./openapi-auth-fields";
import type { OperationRow } from "./openapi-operations-picker";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "api";

/** Une requête rejetée (réseau, saisie invalide), comme un refus du serveur. */
export const refused = (fallback: string) => (error: unknown) => ({
  success: false as const,
  message: error instanceof Error ? error.message : fallback,
});

/** État et actions du générateur « Depuis un Swagger ». */
export function useOpenApiBuilder() {
  const { t } = useTranslations();
  const onRefused = refused(t("mcp-servers:openapi.requestRefused"));
  const utils = trpc.useUtils();
  const preview = trpc.frontend.mcpServers.previewOpenApi.useMutation();
  const create = trpc.frontend.mcpServers.createFromOpenApi.useMutation();
  const [open, setOpen] = useState(false);
  const [specUrl, setSpecUrl] = useState("");
  const [specText, setSpecText] = useState("");
  const [operations, setOperations] = useState<OperationRow[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [auth, setAuth] = useState<AuthState>(NO_AUTH);
  const [privateToMe, setPrivateToMe] = useState(true);
  const source = {
    specUrl: specUrl.trim() || undefined,
    specText: specText.trim() || undefined,
  };

  const analyse = async () => {
    const res = await preview.mutateAsync(source).catch(onRefused);
    if (!res.success) return toast.error(res.message);
    setOperations(res.operations);
    setSelected(
      new Set(
        res.operations.length <= 40 ? res.operations.map((o) => o.name) : [],
      ),
    );
    setName(slug(res.title));
    setBaseUrl(res.baseUrl ?? "");
    setAuth({
      mode: res.auth?.kind ?? "none",
      name: res.auth?.name ?? "",
      value: "",
    });
  };

  const submit = async () => {
    const res = await create
      .mutateAsync({
        ...source,
        name,
        baseUrl,
        operations: [...selected],
        auth: authPayload(auth) ?? undefined,
        privateToMe,
      })
      .catch(onRefused);
    if (!res.success)
      return toast.error(res.message ?? t("mcp-servers:openapi.createRefused"));
    toast.success(
      t("mcp-servers:openapi.created", { name, count: selected.size }),
    );
    utils.frontend.mcpServers.list.invalidate();
    setOpen(false);
    setOperations(null);
    setAuth(NO_AUTH);
  };

  return {
    previewPending: preview.isPending,
    createPending: create.isPending,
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
  };
}
