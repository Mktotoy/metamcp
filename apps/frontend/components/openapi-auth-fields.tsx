"use client";

import { Input } from "@/components/ui/input";
import { useTranslations } from "@/hooks/useTranslations";

export type AuthMode =
  | "keep"
  | "none"
  | "bearer"
  | "basic"
  | "header"
  | "query";
export type AuthState = { mode: AuthMode; name: string; value: string };

export const NO_AUTH: AuthState = { mode: "none", name: "", value: "" };

const PLACEHOLDERS: Partial<Record<AuthMode, string>> = {
  bearer: "bearerPlaceholder",
  basic: "basicPlaceholder",
  header: "keyPlaceholder",
  query: "keyPlaceholder",
};

const isNamed = (mode: AuthMode) => mode === "header" || mode === "query";

/** Vrai quand la saisie est complète (ou qu'il n'y a rien à saisir). */
export const authIsComplete = ({ mode, name, value }: AuthState) =>
  mode === "keep" ||
  mode === "none" ||
  (!!value.trim() && (!isNamed(mode) || !!name.trim()));

/** Ce que l'API attend : absent = garder, null = retirer. */
export function authPayload({ mode, name, value }: AuthState) {
  if (mode === "keep") return undefined;
  if (mode === "none") return null;
  return { kind: mode, value, name: isNamed(mode) ? name : undefined };
}

/** Choix et saisie de la clé d'accès à l'API. */
export function OpenApiAuthFields({
  auth,
  onChange,
  keepLabel,
}: {
  auth: AuthState;
  onChange: (next: AuthState) => void;
  /** Présent en modification, quand une clé est déjà enregistrée. */
  keepLabel?: string;
}) {
  const { t } = useTranslations();
  const { mode } = auth;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 items-center">
        <select
          aria-label={t("mcp-servers:openapi.auth.label")}
          className="h-9 rounded border bg-background px-2 text-sm"
          value={mode}
          onChange={(e) =>
            onChange({ ...auth, mode: e.target.value as AuthMode, value: "" })
          }
        >
          {keepLabel && <option value="keep">{keepLabel}</option>}
          <option value="none">{t("mcp-servers:openapi.auth.none")}</option>
          <option value="bearer">{t("mcp-servers:openapi.auth.bearer")}</option>
          <option value="basic">{t("mcp-servers:openapi.auth.basic")}</option>
          <option value="header">{t("mcp-servers:openapi.auth.header")}</option>
          <option value="query">{t("mcp-servers:openapi.auth.query")}</option>
        </select>
        {isNamed(mode) && (
          <Input
            className="flex-1 min-w-40"
            aria-label={t("mcp-servers:openapi.auth.keyName")}
            placeholder={mode === "header" ? "X-Api-Key" : "api_key"}
            value={auth.name}
            onChange={(e) => onChange({ ...auth, name: e.target.value })}
          />
        )}
      </div>
      {PLACEHOLDERS[mode] && (
        <Input
          type="password"
          autoComplete="new-password"
          aria-label={t("mcp-servers:openapi.auth.credential")}
          placeholder={t(`mcp-servers:openapi.auth.${PLACEHOLDERS[mode]}`)}
          value={auth.value}
          onChange={(e) => onChange({ ...auth, value: e.target.value })}
        />
      )}
    </div>
  );
}
