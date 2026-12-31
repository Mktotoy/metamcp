/** The page list the server and the web app share (@repo/zod-types). */
import { classifyPage, localePath, preferredLocale } from "@repo/zod-types";
import { describe, expect, it } from "vitest";

describe("classifyPage", () => {
  it.each([
    ["/", "/fr"],
    ["/login", "/fr/login"],
    ["/namespaces/a.b", "/fr/namespaces/a.b"],
    ["/consent", "/fr/consent"],
  ])("sends %s to %s in French", (from, to) => {
    expect(classifyPage(from)).toEqual({ kind: "add-locale", bare: from });
    expect(localePath("fr", from)).toBe(to);
  });

  it.each(["/en/login", "/zh/register", "/fr/cors-error"])(
    "%s needs no session",
    (path) => {
      expect(classifyPage(path)).toMatchObject({ kind: "public" });
    },
  );

  it.each([
    "/en",
    "/en/mcp-servers",
    "/en/namespaces",
    "/en/endpoints",
    "/en/api-keys",
    "/en/oauth-clients",
    "/en/settings",
    "/en/access",
    "/en/access-groups",
    "/en/live-logs",
    "/fr/mcp-inspector",
    "/ko/allowed-redirects",
    "/en/consent",
    "/fr/reconnect/1234",
  ])("%s needs a session", (path) => {
    expect(classifyPage(path)).toMatchObject({ kind: "protected" });
  });

  it("reads the record id from a detail page", () => {
    expect(classifyPage("/ko/mcp-servers/1234")).toEqual({
      kind: "protected",
      locale: "ko",
      bare: "/mcp-servers/1234",
      route: "/mcp-servers/:uuid",
      params: { uuid: "1234" },
    });
  });

  it("knows the OAuth callback", () => {
    expect(classifyPage("/fe-oauth/callback")).toEqual({ kind: "callback" });
  });

  it.each([
    "/en/nope",
    "/en/mcp-servers/a/b",
    "/en/mcp-servers/.",
    "/en/mcp-servers/..",
    "/en/mcp-servers/.%2E",
  ])("%s is under the language segment and no page", (path) => {
    expect(classifyPage(path)).toEqual({ kind: "unknown", locale: "en" });
  });

  it.each(["/nope", "/english", "/en-GB/login", "/fe-oauth/callback/x"])(
    "%s is not the app's",
    (path) => {
      expect(classifyPage(path)).toBeNull();
    },
  );
});

describe("preferredLocale", () => {
  it.each([
    ["the visitor's pick", "a=1; preferred-language=fr", "ko", "fr"],
    ["a pick that is not a language", "preferred-language=xx", "ko", "ko"],
    [
      "the browser's first language of ours",
      undefined,
      "de, fr-FR;q=0.9",
      "fr",
    ],
    ["the order the browser gives", undefined, "en-US,en;q=0.9,fr;q=0.8", "en"],
    ["English when nothing fits", undefined, "de", "en"],
    ["English when nothing is said", undefined, undefined, "en"],
    ["no cookie of a longer name", "x-preferred-language=fr", undefined, "en"],
  ])("takes %s", (_label, cookies, accepted, locale) => {
    expect(preferredLocale(cookies, accepted)).toBe(locale);
  });
});
