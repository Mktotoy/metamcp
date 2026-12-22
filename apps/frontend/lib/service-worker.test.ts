/**
 * public/sw.js runs in every operator's browser, in front of an admin UI that
 * shows credentials. These pin what it must not do (store anything, touch data
 * requests or form posts) and the one thing it does (the no-connection page).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { describe, expect, it, vi } from "vitest";

import { SUPPORTED_LOCALES } from "./i18n";

const source = readFileSync(
  path.join(__dirname, "..", "public", "sw.js"),
  "utf8",
);

function loadWorker(fetchImpl: () => Promise<Response>, language = "en-US") {
  const listeners: Record<string, (event: unknown) => void> = {};
  const self = {
    navigator: { language },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      listeners[type] = fn;
    },
  };
  vm.runInNewContext(source, { self, fetch: fetchImpl, Response, URL });
  return (request: { url: string; mode?: string; method?: string }) => {
    const respondWith = vi.fn();
    listeners.fetch!({
      request: { mode: "navigate", method: "GET", ...request },
      respondWith,
    });
    return respondWith.mock.calls[0]?.[0] as Promise<Response> | undefined;
  };
}

const offline = async (): Promise<Response> => {
  throw new TypeError("Failed to fetch");
};

describe("service worker", () => {
  it("never uses Cache Storage", () => {
    expect(source).not.toMatch(/caches\s*\.|cache\.(put|add)/);
  });

  it("returns the server's own response, error pages included", async () => {
    const answer = new Response("bad gateway", { status: 502 });
    const dispatch = loadWorker(async () => answer);
    expect(await dispatch({ url: "https://gw.example/en" })).toBe(answer);
  });

  it("leaves data requests and form posts alone", () => {
    const dispatch = loadWorker(offline);
    const url = "https://gw.example/trpc/x";
    expect(dispatch({ url, mode: "cors" })).toBeUndefined();
    expect(dispatch({ url, method: "POST" })).toBeUndefined();
  });

  it.each(SUPPORTED_LOCALES)(
    "answers a failed %s page load in that language",
    async (locale) => {
      const dispatch = loadWorker(offline);
      const response = await dispatch({
        url: `https://gw.example/${locale}/x`,
      });
      expect(response!.status).toBe(503);
      expect(await response!.text()).toContain(`<html lang="${locale}">`);
    },
  );

  it("falls back to the browser's language, then to English", async () => {
    const html = async (language: string) =>
      (await loadWorker(
        offline,
        language,
      )({ url: "https://gw.example/" }))!.text();
    expect(await html("fr-FR")).toContain('lang="fr"');
    expect(await html("de-DE")).toContain('lang="en"');
  });

  it("puts nothing from the address into the page", async () => {
    const dispatch = loadWorker(offline);
    const response = await dispatch({
      url: "https://gw.example/en/injected-marker?q=injected-marker",
    });
    expect(await response!.text()).not.toContain("injected-marker");
  });
});
