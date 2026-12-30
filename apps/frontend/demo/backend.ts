/**
 * Stands in for the gateway: answers the calls the pages make to their own
 * origin, inside the browser. Reads come from data.ts. Everything else is
 * refused, so the demo never pretends to have saved something, and nothing
 * leaves the page.
 */
import { answers, session } from "./data";

export const REFUSED = "This is a demo: nothing is saved.";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function answerOne(path: string, input: unknown) {
  const [, router, procedure] = path.split(".");
  const routers = answers as Record<
    string,
    Record<string, (input: unknown) => unknown> | undefined
  >;
  const answer = routers[router!]?.[procedure!];
  if (answer) return { result: { data: answer(input) } };
  return {
    error: {
      message: REFUSED,
      code: -32003,
      data: { code: "FORBIDDEN", httpStatus: 403, path },
    },
  };
}

/** Answer a request to the page's own origin. */
export async function answerRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname.startsWith("/trpc/")) {
    // httpBatchLink: comma-separated procedures, and their inputs by position.
    const inputs = JSON.parse(url.searchParams.get("input") ?? "{}") as Record<
      string,
      unknown
    >;
    const paths = decodeURIComponent(url.pathname.slice("/trpc/".length));
    return json(paths.split(",").map((path, n) => answerOne(path, inputs[n])));
  }
  if (url.pathname === "/api/auth/get-session") return json(session);
  if (url.pathname.startsWith("/api/auth/sign-")) {
    return json({ ...session, success: true, redirect: false });
  }
  return json({ error: REFUSED, message: REFUSED }, 403);
}

/** Route every request to the page's own origin to `answerRequest`. */
export function installDemoBackend() {
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const request = new Request(input, init);
    return new URL(request.url).origin === window.location.origin
      ? answerRequest(request)
      : realFetch(input, init);
  };
}
