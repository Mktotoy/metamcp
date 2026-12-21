"use client";

import { useState } from "react";
import { toast } from "sonner";

import { trpc } from "@/lib/trpc";

import type { OperationRow } from "./openapi-operations-picker";

export type AuthMode = "none" | "header" | "query";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "api";

/** État et actions du générateur « Depuis un Swagger ». */
export function useOpenApiBuilder() {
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
  const [authMode, setAuthMode] = useState<AuthMode>("header");
  const [authName, setAuthName] = useState("Authorization");
  const [authValue, setAuthValue] = useState("");
  const [privateToMe, setPrivateToMe] = useState(true);
  const source = {
    specUrl: specUrl.trim() || undefined,
    specText: specText.trim() || undefined,
  };

  const analyse = async () => {
    const res = await preview.mutateAsync(source);
    if (!res.success) return toast.error(res.message);
    setOperations(res.operations);
    setSelected(
      new Set(
        res.operations.length <= 40 ? res.operations.map((o) => o.name) : [],
      ),
    );
    setName(slug(res.title));
    setBaseUrl(res.baseUrl ?? "");
  };

  const submit = async () => {
    const res = await create.mutateAsync({
      ...source,
      name,
      baseUrl,
      operations: [...selected],
      auth:
        authMode !== "none" && authValue
          ? { in: authMode, name: authName, value: authValue }
          : undefined,
      privateToMe,
    });
    if (!res.success) return toast.error(res.message ?? "Création refusée");
    toast.success(`Serveur ${name} créé (${selected.size} outils)`);
    utils.frontend.mcpServers.list.invalidate();
    setOpen(false);
    setOperations(null);
    setAuthValue("");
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
    authMode,
    setAuthMode,
    authName,
    setAuthName,
    authValue,
    setAuthValue,
    privateToMe,
    setPrivateToMe,
    source,
    analyse,
    submit,
  };
}
