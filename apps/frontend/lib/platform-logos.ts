/// <reference types="vite/client" />
const files = import.meta.glob<string>("../components/platform-logos/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

/** The bundled logo of a known AI platform, by its id. */
export const platformLogo = (id: string): string | undefined =>
  files[`../components/platform-logos/${id}.svg`];
