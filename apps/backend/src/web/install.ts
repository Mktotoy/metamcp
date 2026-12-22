/**
 * What makes the web app installable, beside its icons and service worker in
 * public/: the manifest, and the build an open page compares itself with.
 */
import { createHash } from "node:crypto";

import {
  DEFAULT_DESCRIPTION,
  DEFAULT_PRODUCT_NAME,
  resolveBrandText,
} from "@repo/zod-types";
import type { Router } from "express";

import { setBaseHeaders } from "./csp";

/** The built index.html names every asset by its content hash. */
export const buildIdOf = (template: string) =>
  createHash("sha256").update(template).digest("hex").slice(0, 16);

export function manifest(env: NodeJS.ProcessEnv) {
  const name = resolveBrandText(
    env.NEXT_PUBLIC_BRANDING_PRODUCT_NAME,
    DEFAULT_PRODUCT_NAME,
  );
  return {
    id: "/",
    name,
    short_name: name,
    description: resolveBrandText(
      env.NEXT_PUBLIC_BRANDING_DESCRIPTION,
      DEFAULT_DESCRIPTION,
    ),
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/pwa/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

/** Both are read by the browser without a session. */
export function serveInstallFiles(
  router: Router,
  env: NodeJS.ProcessEnv,
  buildId: string,
  production: boolean,
): void {
  const body = JSON.stringify(manifest(env));
  router.get("/manifest.webmanifest", (_req, res) => {
    setBaseHeaders(res, production);
    res.type("application/manifest+json").send(body);
  });
  router.get("/pwa/version", (_req, res) => {
    setBaseHeaders(res, production);
    res.setHeader("Cache-Control", "no-store");
    res.json({ buildId });
  });
}
