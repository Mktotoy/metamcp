"use client";

import { Input } from "@/components/ui/input";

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
  bearer: "Jeton (sans « Bearer »)",
  basic: "utilisateur:mot de passe",
  header: "Valeur de la clé",
  query: "Valeur de la clé",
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
  const { mode } = auth;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 items-center">
        <select
          aria-label="Authentification"
          className="h-9 rounded border bg-background px-2 text-sm"
          value={mode}
          onChange={(e) =>
            onChange({ ...auth, mode: e.target.value as AuthMode, value: "" })
          }
        >
          {keepLabel && <option value="keep">{keepLabel}</option>}
          <option value="none">Sans authentification</option>
          <option value="bearer">Jeton Bearer</option>
          <option value="basic">Identifiant et mot de passe</option>
          <option value="header">Clé dans un en-tête</option>
          <option value="query">{"Clé dans l'URL"}</option>
        </select>
        {isNamed(mode) && (
          <Input
            className="flex-1 min-w-40"
            aria-label="Nom de la clé"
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
          aria-label="Clé d'accès"
          placeholder={`${PLACEHOLDERS[mode]}, chiffré à l'enregistrement`}
          value={auth.value}
          onChange={(e) => onChange({ ...auth, value: e.target.value })}
        />
      )}
    </div>
  );
}
