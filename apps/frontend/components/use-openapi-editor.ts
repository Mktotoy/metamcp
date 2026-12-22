"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useTranslations } from "@/hooks/useTranslations";
import { trpc } from "@/lib/trpc";

import { authPayload, type AuthState, NO_AUTH } from "./openapi-auth-fields";
import type { OperationRow } from "./openapi-operations-picker";
import { refused } from "./use-openapi-builder";

const routeOf = (o: { method: string; path: string }) =>
  `${o.method} ${o.path}`;

/** État et actions de la modification d'un serveur créé depuis un Swagger. */
export function useOpenApiEditor(uuid: string) {
  const { t } = useTranslations();
  const onRefused = refused(t("mcp-servers:openapi.requestRefused"));
  const utils = trpc.useUtils();
  const stored = trpc.frontend.mcpServers.getOpenApi.useQuery(
    { uuid },
    { refetchOnWindowFocus: false },
  );
  const preview = trpc.frontend.mcpServers.previewOpenApi.useMutation();
  const update = trpc.frontend.mcpServers.updateFromOpenApi.useMutation();
  const current = stored.data?.success ? stored.data : undefined;
  const [operations, setOperations] = useState<OperationRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [specUrl, setSpecUrl] = useState("");
  const [specText, setSpecText] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [auth, setAuth] = useState<AuthState>(NO_AUTH);
  // Le document dont viennent les routes affichées, absent tant que ce sont
  // celles déjà enregistrées.
  const [source, setSource] = useState<{
    specUrl?: string;
    specText?: string;
  }>();

  useEffect(() => {
    if (!current) return;
    setOperations(current.operations);
    setSelected(new Set(current.operations.map((o) => o.name)));
    setSpecUrl(current.specUrl ?? "");
    setSpecText("");
    setBaseUrl(current.baseUrl);
    setAuth({ ...NO_AUTH, mode: current.auth ? "keep" : "none" });
    setSource(undefined);
  }, [current]);

  const reread = async () => {
    const next = {
      specUrl: specUrl.trim() || undefined,
      specText: specText.trim() || undefined,
    };
    const res = await preview.mutateAsync(next).catch(onRefused);
    if (!res.success) return toast.error(res.message);
    // Les noms peuvent changer d'une version à l'autre, pas la route.
    const kept = new Set(
      operations.filter((o) => selected.has(o.name)).map(routeOf),
    );
    const still = res.operations.filter((o) => kept.has(routeOf(o)));
    setOperations(res.operations);
    setSelected(new Set(still.map((o) => o.name)));
    setSource(next);
    const gone = kept.size - still.length;
    toast.success(
      t(
        gone
          ? "mcp-servers:openapi.rereadGone"
          : "mcp-servers:openapi.rereadDone",
        { count: res.operations.length, gone },
      ),
    );
  };

  const save = async () => {
    const res = await update
      .mutateAsync({
        uuid,
        ...source,
        baseUrl,
        operations: [...selected],
        auth: authPayload(auth),
      })
      .catch(onRefused);
    if (!res.success)
      return toast.error(res.message ?? t("mcp-servers:openapi.saveRefused"));
    toast.success(t("mcp-servers:openapi.saved", { count: selected.size }));
    await Promise.all([
      utils.frontend.mcpServers.getOpenApi.invalidate({ uuid }),
      utils.frontend.mcpServers.get.invalidate({ uuid }),
    ]);
  };

  return {
    current,
    error: stored.data?.success === false ? stored.data.message : undefined,
    operations,
    selected,
    setSelected,
    specUrl,
    setSpecUrl,
    specText,
    setSpecText,
    baseUrl,
    setBaseUrl,
    auth,
    setAuth,
    reread,
    save,
    rereading: preview.isPending,
    saving: update.isPending,
  };
}
