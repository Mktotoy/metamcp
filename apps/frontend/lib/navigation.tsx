/// <reference types="vite/client" />
/** Routing over the browser history, for the pages, components and hooks. */
import { classifyPage, localePath, preferredLocale } from "@repo/zod-types";
import {
  type AnchorHTMLAttributes,
  createContext,
  type MouseEvent,
  type Ref,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";

/**
 * The folder the app is served from, without its last slash: empty on a
 * gateway, "/metamcp" for the demo on GitHub Pages. The app's own addresses
 * leave it out; only the browser's address bar has it.
 */
const { BASE_URL = "/" } = import.meta.env ?? {};
const BASE = BASE_URL.replace(/\/$/, "");

/** The browser's address for one of the app's. */
export const withBase = (href: string) =>
  href.startsWith("/") && !href.startsWith("//") ? BASE + href : href;

const herePath = () => window.location.pathname.slice(BASE.length) || "/";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

/**
 * The language of an address without one: the visitor's pick, else that of the
 * page they are on, else the browser's.
 */
function localeHere() {
  const page = classifyPage(herePath());
  const current = page && "locale" in page ? [page.locale] : [];
  return preferredLocale(
    document.cookie,
    [...current, ...navigator.languages].join(","),
  );
}

/**
 * Go to an address. Another origin, a path that is not a page, and the two
 * pages the server sends with a content security policy of their own (consent
 * and the OAuth callback) are loaded as documents.
 */
export function navigate(href: string, { replace = false } = {}): void {
  const url = new URL(href, window.location.href);
  const page =
    url.origin === window.location.origin ? classifyPage(url.pathname) : null;
  const path =
    page?.kind === "add-locale"
      ? localePath(localeHere(), page.bare)
      : url.pathname;

  if (!page || page.kind === "callback" || /^\/[a-z]+\/consent$/.test(path)) {
    const address = page
      ? url.origin + withBase(url.pathname) + url.search
      : url.href;
    if (replace) window.location.replace(address);
    else window.location.assign(address);
    return;
  }

  const target = withBase(path) + url.search + url.hash;
  const { pathname, search, hash } = window.location;
  // Going to the current address adds no history entry, as with a plain link;
  // otherwise the next Back would seem to do nothing.
  if (replace || target === pathname + search + hash)
    window.history.replaceState(null, "", target);
  else window.history.pushState(null, "", target);
  listeners.forEach((listener) => listener());
  window.scrollTo(0, 0);
}

// One object for the life of the page: effects list it as a dependency.
const router = {
  push: (href: string) => navigate(href),
  replace: (href: string) => navigate(href, { replace: true }),
  refresh: () => window.location.reload(),
};

export function useRouter() {
  return router;
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, herePath);
}

export function useSearchParams(): URLSearchParams {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  return useMemo(() => new URLSearchParams(search), [search]);
}

export const ParamsContext = createContext<Record<string, string>>({});

export function useParams<
  T extends Record<string, string> = Record<string, string>,
>(): T {
  return useContext(ParamsContext) as T;
}

export class NotFoundError extends Error {}

export function notFound(): never {
  throw new NotFoundError("Page not found");
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  ref?: Ref<HTMLAnchorElement>;
};

export function Link({ href, onClick, ...props }: LinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    // Anything that asks for another tab, window or a download is the browser's.
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (props.target && props.target !== "_self") ||
      props.download !== undefined
    ) {
      return;
    }
    event.preventDefault();
    navigate(href);
  };

  return <a {...props} href={withBase(href)} onClick={handleClick} />;
}
