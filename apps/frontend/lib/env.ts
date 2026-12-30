import { env } from "@/lib/runtime-config";

export const getAppUrl = () => {
  // Check if we're running on the server side
  if (typeof window === "undefined") {
    // Server-side: try to get from process.env first, then runtime env
    const serverUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
    if (serverUrl) {
      return serverUrl;
    }

    // Throw error instead of fallback to localhost for development
    throw new Error(
      "APP_URL or NEXT_PUBLIC_APP_URL environment variable is required but not set",
    );
  }

  // Client-side: the settings the server published
  const NEXT_PUBLIC_APP_URL = env("NEXT_PUBLIC_APP_URL");
  if (!NEXT_PUBLIC_APP_URL) {
    // Fallback to current origin on client side
    return window.location.origin;
  }
  return NEXT_PUBLIC_APP_URL;
};

/**
 * Origin the browser sends its sign-in calls to: the one serving the page.
 *
 * A gateway can answer on two hostnames, a private one for the admin UI
 * (NEXT_PUBLIC_APP_URL) and a public one for OAuth (APP_URL), and
 * /oauth/authorize sends the visitor to /login on the public one. Calling the
 * private host from there is cross-origin: the page's CSP
 * (`connect-src 'self'`) blocks it, and any cookie would land on the wrong
 * host. `/api/auth` is served on every hostname the UI is, so staying on the
 * current origin is always reachable; the backend still decides which origins
 * it trusts (APP_URL and EXTRA_TRUSTED_ORIGINS).
 */
export const getAuthBaseUrl = () =>
  typeof window === "undefined" ? getAppUrl() : window.location.origin;
