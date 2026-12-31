/**
 * Wrap the fetch of a pooled upstream connection so every request carries the
 * current upstream OAuth access token (pooled connections outlive tokens), and
 * a 401 triggers one server-side refresh and a single retry. A 401 that stays
 * flags the server as one to sign in to again.
 */
import { refusedCredentials } from "../metamcp/refused-credentials";
import { getUpstreamAccessToken } from "./token-refresh";

type FetchLike = (url: string | URL, init?: RequestInit) => Promise<Response>;

function withBearer(init: RequestInit | undefined, token: string): RequestInit {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return { ...init, headers };
}

/** A body that can be sent twice (JSON-RPC POSTs are strings). */
function isReplayable(init: RequestInit | undefined): boolean {
  const body = init?.body;
  return body === undefined || body === null || typeof body === "string";
}

export function withUpstreamOAuth(
  mcpServerUuid: string,
  inner: FetchLike,
): FetchLike {
  const send: FetchLike = async (url, init) => {
    const token = await getUpstreamAccessToken(mcpServerUuid);
    const response = await inner(url, token ? withBearer(init, token) : init);
    if (response.status !== 401 || !isReplayable(init)) return response;

    const fresh = await getUpstreamAccessToken(mcpServerUuid, { force: true });
    if (!fresh || fresh === token) return response;
    await response.body?.cancel().catch(() => undefined);
    return inner(url, withBearer(init, fresh));
  };
  return async (url, init) => {
    const response = await send(url, init);
    if (response.status === 401) {
      refusedCredentials.note(mcpServerUuid, "session");
    }
    return response;
  };
}
