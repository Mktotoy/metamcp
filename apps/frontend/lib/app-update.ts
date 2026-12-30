/** How often a visible page asks the server which build it runs. */
export const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

/** The build that sent this page, or null in development. */
export const getBuildId = () =>
  document.querySelector<HTMLMetaElement>('meta[name="app-build"]')?.content ??
  null;

/**
 * Ask the server for its build and return it when it differs from the build
 * this page was rendered by, else null. Every failure is null: a gateway that
 * is restarting, a lost VPN, or a reverse proxy that does not publish the route
 * says nothing about a new version.
 */
export async function findNewBuild(
  pageBuildId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const response = await fetchImpl("/pwa/version", {
      cache: "no-store",
      credentials: "omit",
    });
    if (!response.ok) return null;
    const { buildId } = (await response.json()) as { buildId?: unknown };
    if (typeof buildId !== "string" || buildId === "") return null;
    return buildId === pageBuildId ? null : buildId;
  } catch {
    return null;
  }
}
