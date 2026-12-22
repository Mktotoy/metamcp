import type { CatalogEntry, CatalogField } from "@repo/zod-types";

export type CatalogPick =
  | { kind: "remote"; entry: CatalogEntry }
  | { kind: "local"; entry: CatalogEntry };

/** Repères laissés par le registre : {connection_id}, <chemin>. */
const PLACEHOLDER = /\{([^{}]+)\}|<([^<>]+)>/g;
const placeholders = (text: string) =>
  [...text.matchAll(PLACEHOLDER)].map((m) => m[1] ?? m[2] ?? "");

/** Un champ facultatif reste hors du formulaire : vide, il serait envoyé. */
const isKept = (f: CatalogField) => f.required || f.value !== null;
const isMissing = (f: CatalogField) =>
  isKept(f) && (!f.value || placeholders(f.value).length > 0);
const lines = (fields: CatalogField[]) =>
  fields
    .filter(isKept)
    .map((f) => `${f.name}=${f.value ?? ""}`)
    .join("\n");

/** Valeurs du formulaire d'ajout, et ce qui reste à remplir. */
export function catalogPrefill({ kind, entry }: CatalogPick) {
  const target = kind === "remote" ? entry.remote : entry.local;
  if (!target) return null;
  const fields = "url" in target ? target.headers : target.env;
  const args = "url" in target ? "" : target.args.join(" ");
  const url = "url" in target ? target.url : "";
  return {
    values: {
      name: entry.name,
      description: entry.description,
      type: "url" in target ? target.type : ("STDIO" as const),
      url,
      command: "url" in target ? "" : target.command,
      args,
      env: "url" in target ? "" : lines(fields),
      headers: "url" in target ? lines(fields) : "",
      bearerToken: "",
    },
    missing: [
      ...placeholders(url),
      ...placeholders(args),
      ...fields.filter(isMissing).map((f) => f.name),
    ],
    optional: fields.filter((f) => !isKept(f)).map((f) => f.name),
  };
}
