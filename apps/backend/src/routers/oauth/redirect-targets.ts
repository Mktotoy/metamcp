import type { AllowedRedirect } from "@repo/zod-types";

/**
 * What an OAuth callback is compared against. A target is one of:
 *  - a hostname (`claude.ai`): any https callback on exactly that host;
 *  - an https URL: that callback and no other;
 *  - an https URL ending in `/*`: every callback below that path.
 *
 * Free of the database, so the redirect validator stays synchronous. The saved
 * list reaches it through `setSavedRedirects` (lib/redirect-allowlist.ts).
 */

/**
 * The callbacks each vendor documents, except Mistral's, which its connector
 * form displays. Command-line clients (Claude Code, Codex CLI, Gemini CLI) are
 * not here: they call back to a loopback address, which is always accepted.
 */
export const REDIRECT_PRESETS: readonly AllowedRedirect[] = [
  { label: "Claude", target: "https://claude.ai/api/mcp/auth_callback" },
  { label: "Claude", target: "https://claude.com/api/mcp/auth_callback" },
  {
    label: "ChatGPT / Codex",
    target: "https://chatgpt.com/connector_platform_oauth_redirect",
  },
  {
    label: "ChatGPT / Codex",
    target: "https://chatgpt.com/connector/oauth/*",
  },
  {
    label: "Mistral",
    target: "https://callback.mistral.ai/v1/integrations_auth/oauth2_callback",
  },
  {
    label: "Gemini",
    target: "https://oauth-redirect.googleusercontent.com/r/*",
  },
  {
    label: "Gemini",
    target: "https://oauth-redirect.googleusercontent.com/a/*",
  },
];

let savedRedirects: readonly AllowedRedirect[] | null = null;

export function setSavedRedirects(
  entries: readonly AllowedRedirect[] | null,
): void {
  savedRedirects = entries;
}

/** The administrator's list, or null while none was ever saved. */
export function getSavedRedirects(): readonly AllowedRedirect[] | null {
  return savedRedirects;
}

/** The stored form of a typed target, or null when it is not a valid one. */
export function normalizeRedirectTarget(raw: string): string | null {
  const text = raw.trim();
  if (text === "" || /[\p{Cc}\s]/u.test(text)) return null;
  const isUrl = text.includes("://");

  let url: URL;
  try {
    url = new URL(isUrl ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    return null;
  }
  if (!isUrl) {
    // Anything beyond a bare hostname (port, path, query) must be typed as a
    // URL, so what is allowed is never wider than what was written.
    return url.hostname === text.toLowerCase() && !text.includes("*")
      ? url.hostname
      : null;
  }
  // One wildcard, last, right after a slash: never in the host or mid-path.
  const star = url.href.indexOf("*");
  if (
    star !== -1 &&
    (star !== url.href.length - 1 || !url.href.endsWith("/*"))
  ) {
    return null;
  }
  return url.search && star !== -1 ? null : url.href;
}

/** Whether an already validated https callback falls under a target. */
export function matchesRedirectTarget(callback: URL, target: string): boolean {
  if (!target.includes("://")) {
    return callback.hostname.toLowerCase() === target.trim().toLowerCase();
  }
  return target.endsWith("/*")
    ? callback.href.startsWith(target.slice(0, -1))
    : callback.href === target;
}
