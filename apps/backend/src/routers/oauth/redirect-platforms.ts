import type { AllowedRedirect, RedirectPlatformState } from "@repo/zod-types";

import { matchesRedirectTarget } from "./redirect-targets";

/**
 * The hosted AI platforms whose OAuth callback is known. An administrator
 * switches each one on or off; none is on until someone does.
 *
 * Switching one on lets whoever controls that address receive authorization
 * codes, so an address is added here only from the vendor's documentation
 * (`official`) or from a callback list another MCP provider publishes. Never
 * guess one, and never list a domain where users host their own pages
 * (lovable.app). Command-line and desktop clients call back to a loopback
 * address, which is always accepted, so they are not here.
 */
export interface RedirectPlatform {
  /** Also names the logo in apps/frontend/components/platform-logos. */
  id: string;
  name: string;
  /** The vendor's site. */
  url: string;
  /** The vendor states this address itself. */
  official: boolean;
  targets: readonly string[];
}

// Read on 2026-12-31. Third-party lists used where `official` is false: AWS
// Sign-In, Zuora and World Monitor MCP server documentation.
export const REDIRECT_PLATFORMS: readonly RedirectPlatform[] = [
  {
    id: "claude",
    name: "Claude",
    url: "https://claude.ai",
    official: true,
    targets: [
      "https://claude.ai/api/mcp/auth_callback",
      "https://claude.com/api/mcp/auth_callback",
    ],
  },
  {
    id: "chatgpt",
    name: "ChatGPT / Codex",
    url: "https://chatgpt.com",
    official: true,
    targets: [
      "https://chatgpt.com/connector_platform_oauth_redirect",
      "https://chatgpt.com/connector/oauth/*",
    ],
  },
  {
    // Its connector form displays this address.
    id: "mistral",
    name: "Mistral",
    url: "https://chat.mistral.ai",
    official: true,
    targets: [
      "https://callback.mistral.ai/v1/integrations_auth/oauth2_callback",
    ],
  },
  {
    id: "gemini",
    name: "Gemini",
    url: "https://gemini.google.com",
    official: true,
    targets: [
      "https://oauth-redirect.googleusercontent.com/r/*",
      "https://oauth-redirect.googleusercontent.com/a/*",
    ],
  },
  {
    id: "gemini-enterprise",
    name: "Gemini Enterprise",
    url: "https://cloud.google.com/gemini-enterprise",
    official: true,
    targets: ["https://vertexaisearch.cloud.google.com/oauth-redirect"],
  },
  {
    id: "microsoft-365-copilot",
    name: "Microsoft 365 Copilot",
    url: "https://m365.cloud.microsoft",
    official: true,
    targets: ["https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect"],
  },
  {
    id: "copilot-studio",
    name: "Microsoft Copilot Studio",
    url: "https://copilotstudio.microsoft.com",
    official: false,
    targets: ["https://global.consent.azure-apim.net/redirect/*"],
  },
  {
    id: "perplexity",
    name: "Perplexity",
    url: "https://www.perplexity.ai",
    official: true,
    targets: [
      "https://www.perplexity.ai/rest/connections/oauth_callback",
      "https://enterprise.perplexity.ai/rest/connections/oauth_callback",
    ],
  },
  {
    id: "grok",
    name: "Grok",
    url: "https://grok.com",
    official: false,
    targets: [
      "https://grok.com/connectors-oauth-exchange-code/",
      "https://console.x.ai/connectors-oauth-exchange-code/",
    ],
  },
  {
    id: "meta-ai",
    name: "Meta AI",
    url: "https://www.meta.ai",
    official: false,
    targets: ["https://agent.meta.ai/api/hatch/oauth/callback"],
  },
  {
    id: "dust",
    name: "Dust",
    url: "https://dust.tt",
    official: true,
    targets: [
      "https://dust.tt/oauth/mcp/finalize",
      "https://eu.dust.tt/oauth/mcp/finalize",
      "https://app.dust.tt/oauth/mcp/finalize",
      "https://dust.tt/oauth/mcp_static/finalize",
      "https://eu.dust.tt/oauth/mcp_static/finalize",
      "https://app.dust.tt/oauth/mcp_static/finalize",
    ],
  },
  {
    id: "langdock",
    name: "Langdock",
    url: "https://www.langdock.com",
    official: false,
    targets: ["https://app.langdock.com/api/integrations/*"],
  },
  {
    id: "notion",
    name: "Notion",
    url: "https://www.notion.com",
    official: false,
    targets: [
      "https://www.notion.so/workflows/mcp/oauth/callback",
      "https://app.notion.com/workflows/mcp/oauth/callback",
    ],
  },
  {
    id: "linear",
    name: "Linear",
    url: "https://linear.app",
    official: false,
    targets: ["https://linear.app/connect/mcp/callback"],
  },
  {
    id: "aws-quick",
    name: "Amazon Quick",
    url: "https://aws.amazon.com/quick",
    official: false,
    targets: ["https://quick.aws.com/sn/oauthcallback"],
  },
  {
    id: "cursor",
    name: "Cursor (web)",
    url: "https://cursor.com",
    official: false,
    targets: [
      "https://www.cursor.com/agents/mcp/oauth/callback",
      "https://www.cursor.com/bot/mcp/oauth/callback",
    ],
  },
  {
    id: "vscode-web",
    name: "VS Code (web)",
    url: "https://vscode.dev",
    official: false,
    targets: [
      "https://vscode.dev/redirect",
      "https://insiders.vscode.dev/redirect",
    ],
  },
  {
    id: "devin",
    name: "Devin",
    url: "https://devin.ai",
    official: false,
    targets: ["https://api.devin.ai/mcp/oauth/callback"],
  },
  {
    id: "antigravity",
    name: "Google Antigravity",
    url: "https://antigravity.google",
    official: false,
    targets: ["https://antigravity.google/oauth-callback"],
  },
  {
    id: "factory",
    name: "Factory",
    url: "https://factory.ai",
    official: false,
    targets: [
      "https://app.factory.ai/mcp/oauth/callback",
      "https://app.eu.factory.ai/mcp/oauth/callback",
    ],
  },
  {
    id: "amp",
    name: "Amp",
    url: "https://ampcode.com",
    official: false,
    targets: ["https://ampcode.com/auth/mcp/callback"],
  },
  {
    id: "lovable",
    name: "Lovable",
    url: "https://lovable.dev",
    official: false,
    targets: [
      "https://api.lovable.dev/workspaces/connectors/mcp/oauth/callback",
    ],
  },
  {
    id: "replit",
    name: "Replit",
    url: "https://replit.com",
    official: false,
    targets: ["https://replit.com/connectors/oauth/callback"],
  },
  {
    id: "v0",
    name: "v0",
    url: "https://v0.dev",
    official: false,
    targets: ["https://api.v0.dev/v1/mcp-servers/oauth/callback"],
  },
  {
    id: "n8n",
    name: "n8n Cloud",
    url: "https://n8n.io",
    official: false,
    targets: ["https://oauth.n8n.cloud/oauth2/callback"],
  },
  {
    id: "make",
    name: "Make",
    url: "https://www.make.com",
    official: false,
    targets: ["https://www.make.com/oauth/cb/mcp"],
  },
  {
    id: "postman",
    name: "Postman",
    url: "https://www.postman.com",
    official: false,
    targets: [
      "https://oauth.pstmn.io/v1/callback",
      "https://oauth.pstmn.io/v1/browser-callback",
    ],
  },
];

const isActive = (entry: AllowedRedirect) => entry.enabled !== false;

/** Whether an entry accepts everything a platform's address stands for. */
function covers(entry: AllowedRedirect, target: string): boolean {
  if (entry.target === target) return true;
  // One exact address never stands for everything below a path.
  if (
    target.endsWith("/*") &&
    entry.target.includes("://") &&
    !entry.target.endsWith("/*")
  ) {
    return false;
  }
  return matchesRedirectTarget(
    new URL(target.replace(/\*$/, "")),
    entry.target,
  );
}

export function platformState(
  platform: RedirectPlatform,
  entries: readonly AllowedRedirect[],
): RedirectPlatformState {
  const active = entries.filter(isActive);
  const accepted = platform.targets.filter((target) =>
    active.some((entry) => covers(entry, target)),
  );
  if (accepted.length === 0) return "off";
  return accepted.length === platform.targets.length ? "on" : "partial";
}

function switchOn(
  platform: RedirectPlatform,
  entries: readonly AllowedRedirect[],
): AllowedRedirect[] {
  const own = new Set(platform.targets);
  const active = entries.filter(isActive);
  const missing = platform.targets.filter(
    (target) => !active.some((entry) => covers(entry, target)),
  );
  return [
    // A switched-off copy of one of its addresses gives way to the live one.
    ...entries.filter((entry) => isActive(entry) || !own.has(entry.target)),
    ...missing.map((target) => ({ label: platform.name, target })),
  ];
}

/**
 * The list once a platform is switched on or off.
 *
 * Off means its addresses are refused, whatever let them in: its own entries
 * go, and a wider entry someone added (the hostname alone, say) is switched
 * off rather than deleted. Another platform that relied on that wider entry
 * gets its own addresses instead, so one switch never moves another.
 */
export function switchPlatform(
  platform: RedirectPlatform,
  enabled: boolean,
  entries: readonly AllowedRedirect[],
): AllowedRedirect[] {
  if (enabled) return switchOn(platform, entries);

  const own = new Set(platform.targets);
  const next = entries
    .filter((entry) => !own.has(entry.target))
    .map((entry) =>
      platform.targets.some((target) => covers(entry, target))
        ? { ...entry, enabled: false }
        : entry,
    );
  return REDIRECT_PLATFORMS.filter(
    (other) =>
      other.id !== platform.id &&
      platformState(other, entries) === "on" &&
      platformState(other, next) !== "on",
  ).reduce<AllowedRedirect[]>((list, other) => switchOn(other, list), next);
}
