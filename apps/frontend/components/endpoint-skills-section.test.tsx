import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc", () => ({ trpc: {} }));
vi.mock("@/lib/auth-client", () => ({ authClient: {} }));
vi.mock("@/hooks/useTranslations", () => ({ useTranslations: vi.fn() }));

import en from "../public/locales/en/endpoints.json";
import fr from "../public/locales/fr/endpoints.json";
import { EndpointSkillsForm } from "./endpoint-skills-section";

// Vitest compiles the component's JSX to `React.createElement`.
vi.stubGlobal("React", React);

const t = (key: string) =>
  (en.skills as Record<string, string>)[key.replace("endpoints:skills.", "")] ??
  key;
const render = (over: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    <EndpointSkillsForm
      t={t}
      saving={false}
      onSave={vi.fn()}
      stored={{
        endpoint_uuid: "11111111-1111-4111-8111-111111111111",
        enabled: false,
        directory: null,
        updated_at: null,
        root_configured: true,
        skills: [],
        problems: [],
        ...over,
      }}
    />,
  );

describe("the Skills panel", () => {
  it("shows an endpoint with no settings as off", () => {
    const html = render();
    expect(html).toContain('aria-checked="false"');
    expect(html).not.toContain(en.skills.rootMissing);
  });

  it("says so when the gateway has no skills root", () => {
    expect(render({ root_configured: false })).toContain(
      en.skills.rootMissing.slice(0, 40),
    );
  });

  it("lists what is served and what was left out", () => {
    const html = render({
      enabled: true,
      directory: "team",
      skills: ["alpha", "beta"],
      problems: ["broken: no header"],
    });
    expect(html).toContain("alpha, beta");
    expect(html).toContain("broken: no header");
  });

  it("has the same keys in English and French", () => {
    expect(Object.keys(fr.skills)).toEqual(Object.keys(en.skills));
  });
});
