# Internationalization (i18n) Setup

The gateway picks the language of a page from its address, and the browser translates it. All languages are built into the page.

Default locale is en (English) while zh (Simplified Chinese) is supported. The author can recognize both languages so can better support the translation accuracy there, but you are welcomed to contribute more languages following this doc.

## Project Structure

```
packages/zod-types/src/web-routes.ts   # Languages, page addresses, which language a browser gets
apps/backend/src/web/document.ts       # Redirects to the right language
apps/frontend/
├── app/[locale]/                      # The pages
├── src/routes.tsx                     # Which address shows which page
├── public/locales/{en,fr,ko,zh}/      # The texts, one file per namespace
├── lib/i18n.ts                        # Loads the texts, builds localized addresses
├── hooks/useLocale.ts                 # The current language
├── hooks/useTranslations.ts           # t(), for components
└── components/language-switcher.tsx
```

## Usage

### Client Components

For client components, use the `useTranslations` hook:

```tsx
import { useTranslations } from "@/hooks/useTranslations";

function ClientComponent() {
  const { t, locale } = useTranslations();
  
  return (
    <div>
      <h1>{t('common:title')}</h1>
      <button>{t('auth:signIn')}</button>
    </div>
  );
}
```

### Using Parameters

```tsx
// In translation file: "welcome": "Welcome, {{name}}!"
<span>{t('welcome', { name: 'John' })}</span>
```

## Routing

The language is the first segment of the address, except for English:

### URL Structure

- English: `/mcp-servers`, `/settings`
- Chinese: `/zh/mcp-servers`, `/zh/settings`

### Language detection

A page address without a language is redirected by the gateway to the one in the
`preferred-language` cookie (set by the language switcher), or else to the first supported
language in the browser's own order (`Accept-Language`), or else stays English.

### Navigation

Use the `getLocalizedPath` utility for navigation:

```tsx
import { getLocalizedPath } from "@/lib/i18n";

const localizedPath = getLocalizedPath("/mcp-servers", "zh");
// Returns: "/zh/mcp-servers"
```

## Adding New Translations

1. **Add to English files first** in `public/locales/en/`
2. **Add other languages** in new locale, and the locale to `LOCALES` in `packages/zod-types/src/web-routes.ts`

## Translation Keys

### Key Format

Use colon-separated namespaces:

```json
{
  "server": {
    "create": "Create Server",
    "edit": "Edit Server",
    "status": {
      "online": "Online",
      "offline": "Offline"
    }
  }
}
```

Usage: `t('mcp-servers:server.create')`

### Namespace Organization

- **common**: Shared UI elements (buttons, labels, etc.)
- **auth**: Authentication-related text
- **navigation**: Menu items, navigation text
- **[feature]**: Feature-specific translations

## Language Switching

The `LanguageSwitcher` component provides a dropdown to switch between languages:

```tsx
import { LanguageSwitcher } from "@/components/language-switcher";

function Header() {
  return (
    <header>
      <LanguageSwitcher />
    </header>
  );
}
```

## Best Practices

### 1. Translation Keys

- Use descriptive, hierarchical keys
- Use camelCase for consistency
- Group related translations together

### 2. Interpolation

- Use interpolation for dynamic content
- Keep variable names descriptive

```json
{
  "welcome": "Welcome, {{userName}}!",
  "itemCount": "{{count}} items found"
}
```

### 3. Fallbacks

- Other language translations automatically fall back to English if missing
- Keys are returned as-is if no translation is found

## Troubleshooting

### Common Issues

1. **Missing translations**: Check browser console for missing key warnings
2. **A changed text does not show**: the texts are part of the build, so run `pnpm build` again
3. **Locale not detected**: Check the `preferred-language` cookie and the address


## Contributing

When adding new features:

1. Add English translations first
2. Add other languages (you can use agent like Cursor to generate other files for other locale)
3. Test both locales thoroughly
4. Update this documentation if adding new patterns 