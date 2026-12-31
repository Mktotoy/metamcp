import type { CatalogCategory } from "@repo/zod-types";

/**
 * The well-known services shown first in the catalogue: the official remote
 * server of each vendor, never a third party's.
 *
 * What the vendor publishes in the official registry (`registryName`) replaces
 * what is written here, address included, so an entry follows its vendor. The
 * rest is used while the registry has no entry or does not answer. Addresses
 * read on 2026-12-31 in the registry, or in the vendor's documentation and
 * the MCP directory Langdock publishes.
 *
 * Descriptions are in the frontend's texts (`mcp-servers.json`,
 * `catalog.services`), one per id.
 */
export interface FeaturedService {
  id: string;
  title: string;
  category: CatalogCategory;
  websiteUrl: string;
  url: string;
  type?: "SSE";
  registryName?: string;
}

const s = (
  category: CatalogCategory,
  id: string,
  title: string,
  websiteUrl: string,
  url: string,
  more: Pick<FeaturedService, "registryName" | "type"> = {},
): FeaturedService => ({ id, title, category, websiteUrl, url, ...more });

export const FEATURED_SERVICES: readonly FeaturedService[] = [
  // Productivity
  s(
    "productivity",
    "notion",
    "Notion",
    "https://www.notion.com",
    "https://mcp.notion.com/mcp",
    { registryName: "com.notion/mcp" },
  ),
  s(
    "productivity",
    "slack",
    "Slack",
    "https://slack.com",
    "https://mcp.slack.com/mcp",
  ),
  s(
    "productivity",
    "linear",
    "Linear",
    "https://linear.app",
    "https://mcp.linear.app/mcp",
    { registryName: "app.linear/linear" },
  ),
  s(
    "productivity",
    "atlassian",
    "Atlassian (Jira, Confluence)",
    "https://www.atlassian.com",
    "https://mcp.atlassian.com/v2/mcp",
    { registryName: "com.atlassian/atlassian-mcp-server" },
  ),
  s(
    "productivity",
    "asana",
    "Asana",
    "https://asana.com",
    "https://mcp.asana.com/v2/mcp",
  ),
  s(
    "productivity",
    "monday",
    "monday.com",
    "https://monday.com",
    "https://mcp.monday.com/mcp",
    { registryName: "com.monday/monday.com" },
  ),
  s(
    "productivity",
    "clickup",
    "ClickUp",
    "https://clickup.com",
    "https://mcp.clickup.com/mcp",
  ),
  s(
    "productivity",
    "todoist",
    "Todoist",
    "https://www.todoist.com",
    "https://ai.todoist.net/mcp",
    { registryName: "net.todoist/mcp" },
  ),
  s(
    "productivity",
    "airtable",
    "Airtable",
    "https://www.airtable.com",
    "https://mcp.airtable.com/mcp",
    { registryName: "com.airtable/mcp" },
  ),
  s("productivity", "box", "Box", "https://www.box.com", "https://mcp.box.com"),
  s(
    "productivity",
    "miro",
    "Miro",
    "https://miro.com",
    "https://mcp.miro.com/",
  ),
  s(
    "productivity",
    "fireflies",
    "Fireflies.ai",
    "https://fireflies.ai",
    "https://api.fireflies.ai/mcp",
    { registryName: "ai.fireflies/fireflies" },
  ),
  s(
    "productivity",
    "typeform",
    "Typeform",
    "https://www.typeform.com",
    "https://api.typeform.com/mcp",
    { registryName: "com.typeform/typeform" },
  ),
  s(
    "productivity",
    "jotform",
    "Jotform",
    "https://www.jotform.com",
    "https://mcp.jotform.com/",
    { registryName: "com.jotform/mcp" },
  ),
  s(
    "productivity",
    "zapier",
    "Zapier",
    "https://zapier.com",
    "https://mcp.zapier.com/api/v1/connect",
    { registryName: "com.zapier/mcp" },
  ),
  s(
    "productivity",
    "make",
    "Make",
    "https://www.make.com",
    "https://mcp.make.com/v2",
    { registryName: "com.make/mcp-server" },
  ),

  // Sales and support
  s(
    "sales",
    "hubspot",
    "HubSpot",
    "https://www.hubspot.com",
    "https://mcp.hubspot.com",
  ),
  s(
    "sales",
    "intercom",
    "Intercom",
    "https://www.intercom.com",
    "https://mcp.intercom.com/sse",
    { type: "SSE" },
  ),
  s(
    "sales",
    "attio",
    "Attio",
    "https://attio.com",
    "https://mcp.attio.com/mcp",
  ),
  s(
    "sales",
    "pipedrive",
    "Pipedrive",
    "https://www.pipedrive.com",
    "https://mcp.pipedrive.ai/mcp",
  ),
  s(
    "sales",
    "lemlist",
    "lemlist",
    "https://www.lemlist.com",
    "https://app.lemlist.com/mcp",
  ),

  // Finance
  s(
    "finance",
    "pennylane",
    "Pennylane",
    "https://www.pennylane.com",
    "https://mcp.pennylane.com/mcp",
  ),
  s(
    "finance",
    "spendesk",
    "Spendesk",
    "https://www.spendesk.com",
    "https://public-api.spendesk.com/v1/mcp",
  ),
  s(
    "finance",
    "stripe",
    "Stripe",
    "https://stripe.com",
    "https://mcp.stripe.com",
    { registryName: "com.stripe/mcp" },
  ),
  s(
    "finance",
    "paypal",
    "PayPal",
    "https://www.paypal.com",
    "https://mcp.paypal.com/sse",
    { type: "SSE" },
  ),
  s(
    "finance",
    "square",
    "Square",
    "https://squareup.com",
    "https://mcp.squareup.com/mcp",
  ),

  // Development
  s(
    "development",
    "github",
    "GitHub",
    "https://github.com",
    "https://api.githubcopilot.com/mcp/",
    { registryName: "io.github.github/github-mcp-server" },
  ),
  s(
    "development",
    "gitlab",
    "GitLab",
    "https://about.gitlab.com",
    "https://gitlab.com/api/v4/mcp",
    { registryName: "com.gitlab/mcp" },
  ),
  s(
    "development",
    "sentry",
    "Sentry",
    "https://sentry.io",
    "https://mcp.sentry.dev/mcp",
    { registryName: "io.github.getsentry/sentry-mcp" },
  ),
  s(
    "development",
    "vercel",
    "Vercel",
    "https://vercel.com",
    "https://mcp.vercel.com",
    { registryName: "com.vercel/vercel-mcp" },
  ),
  s(
    "development",
    "supabase",
    "Supabase",
    "https://supabase.com",
    "https://mcp.supabase.com/mcp",
    { registryName: "com.supabase/mcp" },
  ),
  s(
    "development",
    "neon",
    "Neon",
    "https://neon.com",
    "https://mcp.neon.tech/mcp",
  ),
  s(
    "development",
    "prisma",
    "Prisma",
    "https://www.prisma.io",
    "https://mcp.prisma.io/mcp",
    { registryName: "io.prisma/mcp" },
  ),
  s(
    "development",
    "cloudflare",
    "Cloudflare",
    "https://www.cloudflare.com",
    "https://mcp.cloudflare.com/mcp",
  ),
  s(
    "development",
    "render",
    "Render",
    "https://render.com",
    "https://mcp.render.com/mcp",
  ),
  s(
    "development",
    "railway",
    "Railway",
    "https://railway.com",
    "https://mcp.railway.com/",
    { registryName: "com.railway/mcp" },
  ),
  s(
    "development",
    "digitalocean",
    "DigitalOcean",
    "https://www.digitalocean.com",
    "https://mcp.digitalocean.com/mcp",
    { registryName: "com.digitalocean/mcp" },
  ),
  s(
    "development",
    "postman",
    "Postman",
    "https://www.postman.com",
    "https://mcp.postman.com/mcp",
    { registryName: "com.postman/postman-mcp-server" },
  ),
  s(
    "development",
    "context7",
    "Context7",
    "https://context7.com",
    "https://mcp.context7.com/mcp",
    { registryName: "io.github.upstash/context7" },
  ),
  s(
    "development",
    "deepwiki",
    "DeepWiki",
    "https://deepwiki.com",
    "https://mcp.deepwiki.com/mcp",
  ),
  s(
    "development",
    "microsoft-learn",
    "Microsoft Learn",
    "https://learn.microsoft.com",
    "https://learn.microsoft.com/api/mcp",
    { registryName: "com.microsoft/microsoft-learn-mcp" },
  ),

  // Design and web
  s(
    "design",
    "figma",
    "Figma",
    "https://www.figma.com",
    "https://mcp.figma.com/mcp",
  ),
  s(
    "design",
    "canva",
    "Canva",
    "https://www.canva.com",
    "https://mcp.canva.com/mcp",
  ),
  s(
    "design",
    "webflow",
    "Webflow",
    "https://webflow.com",
    "https://mcp.webflow.com/mcp",
    { registryName: "com.webflow/mcp" },
  ),
  s("design", "wix", "Wix", "https://www.wix.com", "https://mcp.wix.com/mcp", {
    registryName: "com.wix/mcp",
  }),

  // Data, search and AI
  s(
    "data",
    "posthog",
    "PostHog",
    "https://posthog.com",
    "https://mcp.posthog.com/mcp",
    { registryName: "com.posthog/mcp" },
  ),
  s(
    "data",
    "amplitude",
    "Amplitude",
    "https://amplitude.com",
    "https://mcp.amplitude.com/mcp",
    { registryName: "com.amplitude/mcp-server" },
  ),
  s(
    "data",
    "ahrefs",
    "Ahrefs",
    "https://ahrefs.com",
    "https://api.ahrefs.com/mcp/mcp",
    { registryName: "com.ahrefs/mcp" },
  ),
  s("data", "apify", "Apify", "https://apify.com", "https://mcp.apify.com/", {
    registryName: "com.apify/apify-mcp-server",
  }),
  s("data", "exa", "Exa", "https://exa.ai", "https://mcp.exa.ai/mcp", {
    registryName: "ai.exa/exa",
  }),
  s(
    "data",
    "huggingface",
    "Hugging Face",
    "https://huggingface.co",
    "https://huggingface.co/mcp?login",
    { registryName: "co.huggingface/hf-mcp-server" },
  ),
];
