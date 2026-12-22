/// <reference types="vite/client" />
import { type Locale, LOCALES } from "@repo/zod-types";

export const SUPPORTED_LOCALES = LOCALES;
export type SupportedLocale = Locale;

export const LOCALE_NAMES = {
  en: "English",
  zh: "中文",
  ko: "한국어",
  fr: "Français",
} as const;

// Type for translations
export type Translations = {
  common: Record<string, any>;
  auth: Record<string, any>;
  navigation: Record<string, any>;
  "mcp-servers": Record<string, any>;
  namespaces: Record<string, any>;
  endpoints: Record<string, any>;
  "api-keys": Record<string, any>;
  "oauth-clients": Record<string, any>;
  access: Record<string, any>;
  settings: Record<string, any>;
  search: Record<string, any>;
  inspector: Record<string, any>;
  logs: Record<string, any>;
  validation: Record<string, any>;
};

// Utility functions for working with localized paths
export function getPathnameWithoutLocale(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const firstSegment = segments[0];

  if (SUPPORTED_LOCALES.includes(firstSegment as SupportedLocale)) {
    return "/" + segments.slice(1).join("/");
  }

  return pathname;
}

export function getLocalizedPath(
  pathname: string,
  locale: SupportedLocale,
): string {
  const pathnameWithoutLocale = getPathnameWithoutLocale(pathname);

  if (locale === "en") {
    return pathnameWithoutLocale;
  }

  return `/${locale}${pathnameWithoutLocale === "/" ? "" : pathnameWithoutLocale}`;
}

// Part of the page, not loaded after it: a message shown before the texts were
// there showed its key.
const files = import.meta.glob<Record<string, any>>(
  "../public/locales/*/*.json",
  { eager: true, import: "default" },
);

const dictionaries = {} as Record<SupportedLocale, Translations>;
for (const locale of SUPPORTED_LOCALES) {
  // English fills whatever a file of another language does not have.
  const texts: Record<string, Record<string, any>> = {};
  for (const source of new Set(["en", locale])) {
    for (const [file, content] of Object.entries(files)) {
      const [, language, name] = /([^/]+)\/([^/]+)\.json$/.exec(file)!;
      if (language === source) texts[name!] = { ...texts[name!], ...content };
    }
  }
  dictionaries[locale] = texts as Translations;
}

export const translationsFor = (locale: SupportedLocale): Translations =>
  dictionaries[locale];

// Helper function to get nested translation value
export function getTranslation(
  dictionary: Translations,
  key: string,
  params?: Record<string, string | number>,
): string {
  const parts = key.split(":");
  let value: any = dictionary;

  // First, navigate to the correct namespace (before the colon)
  if (parts.length > 1) {
    const namespace = parts[0]!;
    if (value && typeof value === "object" && namespace in value) {
      value = value[namespace];
    } else {
      return key; // Return the key if namespace not found
    }

    // Then navigate through the nested structure using dots
    const nestedKeys = parts[1]!.split(".");
    for (const k of nestedKeys) {
      if (value && typeof value === "object" && k in value) {
        value = value[k];
      } else {
        return key; // Return the key if translation not found
      }
    }
  } else {
    // Handle keys without namespace (legacy support)
    const keys = key.split(".");
    for (const k of keys) {
      if (value && typeof value === "object" && k in value) {
        value = value[k];
      } else {
        return key; // Return the key if translation not found
      }
    }
  }

  if (typeof value !== "string") {
    return key; // Return the key if the final value is not a string
  }

  // Simple parameter interpolation
  if (params) {
    return value.replace(/\{\{(\w+)\}\}/g, (match, paramKey) => {
      return params[paramKey]?.toString() || match;
    });
  }

  return value;
}

// Supported key formats:
// - "namespace:key" - simple namespace with key
// - "namespace:nested.key" - namespace with nested key using dots
// - "namespace:deeply.nested.key.path" - namespace with deeply nested key path
// - "key" - legacy format without namespace (uses dots for nesting)
// Example: "search:dialog.form.ownership.private" will access dictionary.search.dialog.form.ownership.private
