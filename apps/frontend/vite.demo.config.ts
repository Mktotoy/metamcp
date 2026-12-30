/**
 * Builds the public demo (demo/) as static files that any host can serve:
 * `pnpm build:demo`, into dist-demo/. `base` is the folder it is served
 * from on GitHub Pages; pass `--base /` for a host that serves it at its root.
 */
import { copyFileSync } from "node:fs";
import path from "node:path";

import { defineConfig, mergeConfig, type Plugin } from "vite";

import base from "./vite.config";

const outDir = path.join(import.meta.dirname, "dist-demo");
const NAME = "MetaMCP by Mktotoy";

function demoDocument(): Plugin {
  let folder = "/";
  return {
    name: "demo-document",
    configResolved: (config) => {
      folder = config.base;
    },
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        html.replace("/src/main.tsx", "/demo/main.tsx").replace(
          "<!--app-head-->",
          `<title>${NAME} (demo)</title>\n` +
            `<script type="application/json" id="app-config">${JSON.stringify({
              NEXT_PUBLIC_BRANDING_PRODUCT_NAME: NAME,
              NEXT_PUBLIC_BRANDING_ORG_NAME: "MetaMCP",
              NEXT_PUBLIC_BRANDING_LOGO_PATH: `${folder}pwa/logo.png`,
            })}</script>`,
        ),
    },
    // A static host sends 404.html for an address it has no file for, which is
    // every page but the first.
    closeBundle: () =>
      copyFileSync(
        path.join(outDir, "index.html"),
        path.join(outDir, "404.html"),
      ),
  };
}

export default mergeConfig(
  base,
  defineConfig({
    base: "/metamcp/",
    plugins: [demoDocument()],
    build: { outDir, copyPublicDir: true, target: "es2022" },
  }),
);
