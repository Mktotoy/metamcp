/**
 * Service worker of the web UI. It does one thing: when a page cannot be
 * reached at all, it answers with a short "no connection" page instead of the
 * browser's error screen.
 *
 * It stores nothing. The UI shows server credentials and OAuth state, so no
 * response is ever put in Cache Storage, and since nothing is cached, a reload
 * always gets the build the server runs.
 */
const TEXT = {
  en: {
    title: "No connection",
    body: "The gateway cannot be reached. Check your network, and your VPN or Tailscale if you use one.",
    retry: "Try again",
  },
  fr: {
    title: "Connexion impossible",
    body: "La passerelle est injoignable. Vérifiez votre réseau, ainsi que votre VPN ou Tailscale si vous en utilisez un.",
    retry: "Réessayer",
  },
  zh: {
    title: "无法连接",
    body: "无法访问网关。请检查网络，以及您使用的 VPN 或 Tailscale。",
    retry: "重试",
  },
  ko: {
    title: "연결할 수 없음",
    body: "게이트웨이에 연결할 수 없습니다. 네트워크와 사용 중인 VPN 또는 Tailscale을 확인하세요.",
    retry: "다시 시도",
  },
};

function pickLocale(url) {
  const fromPath = new URL(url).pathname.split("/")[1];
  if (Object.hasOwn(TEXT, fromPath)) return fromPath;
  const fromBrowser = (self.navigator.language || "").slice(0, 2);
  return Object.hasOwn(TEXT, fromBrowser) ? fromBrowser : "en";
}

function offlinePage(url) {
  const locale = pickLocale(url);
  const { title, body, retry } = TEXT[locale];
  // Only the constants above go into the markup. The empty href reloads the
  // address the user asked for.
  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
:root { color-scheme: light dark; }
body { margin: 0; min-height: 100vh; display: grid; place-content: center; justify-items: center; gap: 1rem; padding: 1.5rem; box-sizing: border-box; font-family: system-ui, sans-serif; text-align: center; }
h1, p { margin: 0; max-width: 28rem; }
h1 { font-size: 1.5rem; }
a { padding: 0.75rem 1.25rem; border-radius: 0.5rem; background: #2563eb; color: #fff; text-decoration: none; }
</style>
</head>
<body><h1>${title}</h1><p>${body}</p><a href="">${retry}</a></body>
</html>`;
  return new Response(html, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  // Page loads only. Data requests, MCP streams and form posts (the OAuth
  // consent screen) go straight to the network, untouched by this worker.
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  event.respondWith(fetch(request).catch(() => offlinePage(request.url)));
});
