import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { loadTranslations, SUPPORTED_LOCALES } from "./i18n";

const LOCALES_DIR = join(__dirname, "..", "public", "locales");

function leafKeys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object") return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    leafKeys(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe("French locale", () => {
  it("is a supported locale", () => {
    expect(SUPPORTED_LOCALES).toContain("fr");
  });

  it("has every English key in each French file", () => {
    const files = readdirFiles(join(LOCALES_DIR, "en"));
    for (const file of files) {
      const en = JSON.parse(
        readFileSync(join(LOCALES_DIR, "en", file), "utf8"),
      );
      const fr = JSON.parse(
        readFileSync(join(LOCALES_DIR, "fr", file), "utf8"),
      );
      const missing = leafKeys(en).filter((k) => {
        const parts = k.split(".");
        let node: unknown = fr;
        for (const p of parts) {
          if (node === null || typeof node !== "object") return true;
          node = (node as Record<string, unknown>)[p];
        }
        return node === undefined;
      });
      expect(missing, `${file} missing keys`).toEqual([]);
    }
  });

  it("loads French strings with English fallback", async () => {
    const t = await loadTranslations("fr");
    expect(t.common.save).toBe("Enregistrer");
    expect(t.auth.signIn).toBe("Se connecter");
  });
});

function readdirFiles(dir: string): string[] {
  return readdirSync(dir).filter((f) => f.endsWith(".json"));
}
