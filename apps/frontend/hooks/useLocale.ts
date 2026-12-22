import { classifyPage } from "@repo/zod-types";

import type { SupportedLocale } from "@/lib/i18n";
import { usePathname } from "@/lib/navigation";

/** The language of the page's address; the OAuth callback has none. */
export function useLocale(): SupportedLocale {
  const page = classifyPage(usePathname());
  return page && "locale" in page ? page.locale : "en";
}
