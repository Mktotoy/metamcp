import { useCallback } from "react";

import { getTranslation, translationsFor } from "@/lib/i18n";

import { useLocale } from "./useLocale";

export function useTranslations() {
  const locale = useLocale();
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) =>
      getTranslation(translationsFor(locale), key, params),
    [locale],
  );
  return { t, locale };
}
