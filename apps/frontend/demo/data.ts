/// <reference types="vite/client" />
/**
 * Everything the demo shows. All of it is invented: the people, the companies,
 * the addresses (example.com, 192.0.2.0/24, both reserved for examples). The
 * public services of the catalogue and the AI platforms are the real lists.
 * Never paste an export of a real gateway here: this file is published.
 */
import type { AppRouter } from "@repo/trpc";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import { FEATURED_SERVICES } from "../../backend/src/lib/mcp-catalog/featured";
import {
  platformState,
  REDIRECT_PLATFORMS,
} from "../../backend/src/routers/oauth/redirect-platforms";

type Inputs = inferRouterInputs<AppRouter>["frontend"];
type Outputs = inferRouterOutputs<AppRouter>["frontend"];

/** Answers by router and procedure, held to the shapes the real API returns. */
type Answers = {
  [R in keyof Outputs]?: {
    [P in keyof Outputs[R]]?: (
      input: P extends keyof Inputs[R] ? Inputs[R][P] : never,
    ) => Outputs[R][P];
  };
};

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const now = Date.now();
const ago = (ms: number) => new Date(now - ms).toISOString();
const id = (group: number, n: number) =>
  `${String(group).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Server = Outputs["mcpServers"]["list"]["data"][number];
type Tool = Outputs["tools"]["getByMcpServerUuid"]["data"][number];
type Namespace = Outputs["namespaces"]["list"]["data"][number];
type Endpoint = Outputs["endpoints"]["list"]["data"][number];
type User = Outputs["users"]["list"]["users"][number];
type ApiKey = Outputs["apiKeys"]["listAll"]["apiKeys"][number];

// People ---------------------------------------------------------------------

const person = (
  n: number,
  name: string,
  role: "admin" | "member",
  extra: Partial<User> = {},
): User => ({
  id: `demo-user-${n}`,
  name,
  email: `${name.split(" ")[0]!.toLowerCase()}@example.com`,
  role,
  emailVerified: true,
  disabled: false,
  disabled_at: null,
  disabled_by: null,
  created_at: ago((200 - n * 20) * DAY),
  updated_at: ago(n * DAY),
  last_session_refresh_at: ago(n * 47 * MINUTE),
  active_session_count: 1,
  active_oauth_token_count: 1,
  active_api_key_count: 1,
  ...extra,
});

const users: User[] = [
  person(1, "Alex Demo", "admin", { active_session_count: 2 }),
  person(2, "Sam Example", "member"),
  person(3, "Robin Sample", "member", { active_api_key_count: 0 }),
  person(4, "Charlie Former", "member", {
    disabled: true,
    disabled_at: ago(12 * DAY),
    disabled_by: "demo-user-1",
    active_session_count: 0,
    active_oauth_token_count: 0,
    active_api_key_count: 0,
  }),
];
const me = users[0]!;

export const session = {
  session: {
    id: "demo-session",
    userId: me.id,
    token: "demo",
    expiresAt: new Date(now + 7 * DAY).toISOString(),
    createdAt: ago(DAY),
    updatedAt: ago(DAY),
  },
  user: {
    id: me.id,
    name: me.name,
    email: me.email,
    role: me.role,
    emailVerified: true,
    createdAt: me.created_at,
    updatedAt: me.updated_at,
  },
};

// Tool servers and their tools -----------------------------------------------

const server = (
  n: number,
  name: string,
  description: string,
  connection: Partial<Server>,
): Server => ({
  uuid: id(1, n),
  name,
  description,
  type: "STREAMABLE_HTTP",
  command: null,
  args: [],
  env: {},
  url: `https://${name}.example.com/mcp`,
  created_at: ago((90 - n * 7) * DAY),
  bearerToken: null,
  headers: {},
  user_id: null,
  error_status: "NONE",
  ...connection,
});

const servers: Server[] = [
  server(1, "code-forge", "Repositories, issues and pull requests", {}),
  server(2, "team-notes", "Shared notes and meeting minutes", {}),
  server(3, "sales-db", "Read-only access to the sales database", {
    type: "STDIO",
    command: "npx",
    args: ["-y", "example-postgres-mcp"],
    env: { DATABASE_URL: "postgres://reader@db.example.com/sales" },
    url: null,
  }),
  server(4, "weather", "Forecasts, generated from an OpenAPI document", {}),
  server(5, "helpdesk", "Customer tickets", { type: "SSE" }),
  server(6, "calendar", "Meetings and availability", {
    user_id: me.id,
    credentials_refused: true,
  }),
  server(7, "legacy-crm", "Old customer database, being retired", {
    error_status: "ERROR",
    last_connect_failure: {
      at: ago(18 * MINUTE),
      reason: "connect ECONNREFUSED 192.0.2.17:443",
    },
  }),
  server(8, "contact-book", "Subscription not renewed, kept just in case", {
    set_aside_at: ago(9 * DAY),
  }),
];

/** Made-up icons, one per server that has one. */
const serverIcons = Object.fromEntries(
  ["🛠️", "📝", "🗄️", "⛅", "🎧", "📅", null, "📇"].flatMap((glyph, n) =>
    glyph
      ? [
          [
            servers[n]!.uuid,
            `data:image/svg+xml,${encodeURIComponent(
              `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><text x="12" y="19" font-size="19" text-anchor="middle">${glyph}</text></svg>`,
            )}`,
          ],
        ]
      : [],
  ),
);

/** [name, description, parameters, what it does to data] */
type ToolSketch = [string, string, string[], "read" | "write" | "delete"];

const sketches: ToolSketch[][] = [
  [
    ["search_code", "Search code across repositories", ["query"], "read"],
    ["list_issues", "List the issues of a repository", ["repo"], "read"],
    ["create_issue", "Open an issue", ["repo", "title", "body"], "write"],
    ["merge_pull_request", "Merge a pull request", ["repo", "number"], "write"],
    ["delete_branch", "Delete a branch", ["repo", "branch"], "delete"],
  ],
  [
    ["search_notes", "Full-text search in the notes", ["query"], "read"],
    ["get_note", "Read one note", ["note_id"], "read"],
    ["append_to_note", "Add text to a note", ["note_id", "text"], "write"],
  ],
  [
    ["list_tables", "List the tables and their columns", [], "read"],
    ["run_query", "Run a SELECT and return the rows", ["sql"], "read"],
  ],
  [
    ["get_forecast", "Forecast for a city", ["city"], "read"],
    ["get_alerts", "Weather alerts in force", ["region"], "read"],
  ],
  [
    ["search_tickets", "Find tickets by text or status", ["query"], "read"],
    ["reply_to_ticket", "Send a reply", ["ticket_id", "message"], "write"],
    ["close_ticket", "Close a ticket", ["ticket_id"], "write"],
    ["purge_ticket", "Erase a ticket for good", ["ticket_id"], "delete"],
  ],
  [
    ["list_events", "Events between two dates", ["from", "to"], "read"],
    ["create_event", "Add an event", ["title", "start", "end"], "write"],
  ],
  [["find_customer", "Look up a customer", ["name"], "read"]],
  [["search_contacts", "Find a contact", ["query"], "read"]],
];

const tools: Tool[] = sketches.flatMap((list, s) =>
  list.map(([name, description, parameters, effect], t) => ({
    uuid: id(2, (s + 1) * 100 + t),
    name,
    title: null,
    description,
    toolSchema: {
      type: "object" as const,
      properties: Object.fromEntries(
        parameters.map((p) => [p, { type: "string" }]),
      ),
      required: parameters,
    },
    annotations: {
      readOnlyHint: effect === "read",
      destructiveHint: effect === "delete",
    },
    created_at: ago(60 * DAY),
    updated_at: ago(2 * DAY),
    mcp_server_uuid: servers[s]!.uuid,
  })),
);
const toolsOf = (uuid: string) =>
  tools.filter((tool) => tool.mcp_server_uuid === uuid);

// Namespaces and endpoints ---------------------------------------------------

const namespace = (
  n: number,
  name: string,
  description: string,
  tool_policy: Namespace["tool_policy"],
): Namespace => ({
  uuid: id(3, n),
  name,
  description,
  created_at: ago((80 - n * 10) * DAY),
  updated_at: ago(n * DAY),
  user_id: null,
  tool_policy,
});

const namespaces = [
  namespace(1, "everyday", "Notes, calendar and weather", "allow_all"),
  namespace(2, "engineering", "Everyday, plus code and data", "allow_all"),
  namespace(
    3,
    "support",
    "Tickets, without the destructive tools",
    "allowlist",
  ),
];
/** Which servers each namespace mounts, in the order of `namespaces`. */
const mounts = [
  [2, 4, 6, 8],
  [1, 3],
  [5, 7],
].map((list) => list.map((n) => servers[n - 1]!));

const namespaceIndex = (uuid: string) =>
  namespaces.findIndex((item) => item.uuid === uuid);

function toolsInNamespace(uuid: string) {
  return (mounts[namespaceIndex(uuid)] ?? []).flatMap((mounted) =>
    toolsOf(mounted.uuid).map((tool) => ({
      ...tool,
      serverName: mounted.name,
      serverUuid: mounted.uuid,
      status:
        mounted.set_aside_at ||
        (namespaces[namespaceIndex(uuid)]!.tool_policy === "allowlist" &&
          tool.annotations?.destructiveHint)
          ? ("INACTIVE" as const)
          : ("ACTIVE" as const),
    })),
  );
}

const endpoint = (
  n: number,
  name: string,
  description: string,
  extra: Partial<Endpoint> = {},
): Endpoint => ({
  uuid: id(4, n),
  name,
  description,
  namespace_uuid: namespaces[n - 1]!.uuid,
  namespace: namespaces[n - 1]!,
  enable_api_key_auth: true,
  require_scoped_api_key: false,
  enableClientMaxRate: false,
  enableMaxRate: false,
  enable_oauth: true,
  use_query_param_auth: false,
  created_at: ago((70 - n * 10) * DAY),
  updated_at: ago(n * DAY),
  user_id: null,
  ...extra,
});

const endpoints: Endpoint[] = [
  endpoint(1, "everyday", "For every assistant of the team"),
  endpoint(2, "engineering", "For coding agents", {
    require_scoped_api_key: true,
  }),
  endpoint(3, "support", "For the support desk", {
    enableMaxRate: true,
    maxRate: 60,
    maxRateSeconds: 60,
  }),
];
/** The support endpoint is the one only a group may reach. */
const isRestricted = (item: Endpoint) => item.name === "support";
/** The engineering endpoint shows the short tool list. */
const isLean = (uuid: string) => uuid === endpoints[1]!.uuid;

const chars = (list: unknown[]) => JSON.stringify(list).length;

// Access ---------------------------------------------------------------------

const apiKey = (
  n: number,
  name: string,
  owner: User,
  extra: Partial<ApiKey> = {},
): ApiKey => ({
  uuid: id(5, n),
  name,
  key_prefix: `sk_mt_demo${n}`,
  user_id: owner.id,
  owner_email: owner.email,
  endpoint_uuid: null,
  acts_as_user_id: null,
  acts_as_email: null,
  admin_plane: false,
  admin_plane_scope: "sync",
  created_at: ago((50 - n * 5) * DAY),
  last_used_at: ago(n * 33 * MINUTE),
  is_active: true,
  allowed_cidrs: null,
  ip_policy_mode: "off",
  last_used_ip: `192.0.2.${10 + n}`,
  ...extra,
});

const apiKeys: ApiKey[] = [
  apiKey(1, "Coding agent", me, { endpoint_uuid: endpoints[1]!.uuid }),
  apiKey(2, "Support bot", users[1]!, {
    endpoint_uuid: endpoints[2]!.uuid,
    ip_policy_mode: "enforce",
    allowed_cidrs: ["192.0.2.0/24"],
  }),
  apiKey(3, "Old laptop", me, {
    is_active: false,
    last_used_at: ago(41 * DAY),
  }),
];

const groups = [
  {
    uuid: id(6, 1),
    name: "Support team",
    description: "People who answer customers",
    created_at: ago(30 * DAY),
    members: [users[0]!, users[1]!],
    endpoints: [endpoints[2]!],
  },
];
const groupSummary = (group: (typeof groups)[number]) => ({
  uuid: group.uuid,
  name: group.name,
  description: group.description,
  created_at: group.created_at,
  member_count: group.members.length,
  endpoint_count: group.endpoints.length,
});
const gate = (item: Endpoint) => ({
  endpoint_uuid: item.uuid,
  restricted: isRestricted(item),
  enable_oauth: item.enable_oauth,
  enable_api_key_auth: item.enable_api_key_auth,
  require_scoped_api_key: item.require_scoped_api_key,
});

type OAuthClient = Outputs["oauthClients"]["list"]["clients"][number];
const oauthClient = (
  n: number,
  name: string,
  approved: boolean,
): OAuthClient => ({
  client_id: `demo-client-${n}`,
  client_name: name,
  redirect_uris: [`https://assistant-${n}.example.com/oauth/callback`],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
  scope: "admin",
  has_client_secret: false,
  approval_status: approved ? "approved" : "pending",
  registration_source: "dcr",
  approved_by: approved ? me.id : null,
  approved_at: approved ? ago(20 * DAY) : null,
  rejected_at: null,
  registered_from_ip: `192.0.2.${40 + n}`,
  approved_by_policy: false,
  approved_automatically: n === 3,
  created_at: ago((21 - n * 10) * DAY),
  updated_at: null,
});
const oauthClients = [
  oauthClient(1, "Example Assistant", true),
  oauthClient(2, "Unknown Desktop App", false),
  {
    ...oauthClient(3, "Example Desktop Agent", true),
    redirect_uris: ["http://127.0.0.1:33418/callback"],
    approved_by: null,
    approved_at: ago(2 * DAY),
    created_at: ago(2 * DAY),
  },
];

// Activity -------------------------------------------------------------------

type LogEntry = Outputs["logs"]["get"]["data"][number];
const logs: LogEntry[] = Array.from({ length: 24 }, (_, n) => {
  const tool = tools[(n * 5) % 18]!;
  const from = servers.find((item) => item.uuid === tool.mcp_server_uuid)!;
  const base = {
    id: `demo-log-${n}`,
    timestamp: ago((24 - n) * 2.5 * MINUTE),
    serverName: from.name,
    serverUuid: from.uuid,
    clientName: n % 3 === 0 ? "support-bot" : "coding-agent",
    sessionId: `demo-session-${n % 4}`,
  };
  if (n % 8 === 6) {
    const broken = servers[6]!;
    return {
      ...base,
      category: "connection",
      level: "error",
      serverName: broken.name,
      serverUuid: broken.uuid,
      message: "Connection failed",
      error: broken.last_connect_failure!.reason!,
    };
  }
  return {
    ...base,
    category: "tool_call",
    level: "info",
    toolName: tool.name,
    durationMs: 40 + ((n * 137) % 900),
    message: `${from.name}__${tool.name} succeeded`,
  };
});

// The answers ----------------------------------------------------------------

const ok = <T>(data: T) => ({ success: true as const, data });
const NOT_IN_DEMO = {
  success: false as const,
  message: "Not available in the demo.",
};

// Catalogue ------------------------------------------------------------------

type CatalogEntry =
  Outputs["mcpCatalog"]["featured"]["services"][number]["entry"];

const logoFiles = import.meta.glob<string>("./logos/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

const catalogEntry = (
  entry: Pick<CatalogEntry, "id" | "name" | "title" | "websiteUrl"> &
    Partial<CatalogEntry>,
  url: string,
): CatalogEntry => ({
  description: "",
  version: "1.0.0",
  updatedAt: null,
  remote: { type: "STREAMABLE_HTTP", url, headers: [] },
  local: null,
  ...entry,
});

const registryEntries = [
  ["garden-planner", "Garden Planner", "What to sow this month, by region"],
  ["train-times", "Train Times", "Departures and delays of a station"],
  ["recipe-box", "Recipe Box", "Recipes from what is left in the fridge"],
].map(([name, title, description], n) =>
  catalogEntry(
    {
      id: `com.example/${name}`,
      name: name!,
      title: title!,
      description: description!,
      websiteUrl: `https://${name}.example.com`,
      updatedAt: ago((n + 1) * 3 * DAY),
    },
    `https://${name}.example.com/mcp`,
  ),
);

const allowedRedirects = [
  ...REDIRECT_PLATFORMS.filter(({ id }) =>
    ["claude", "chatgpt", "mistral"].includes(id),
  ).flatMap(({ name, targets }) =>
    targets.map((target) => ({ label: name, target })),
  ),
  { label: "Example Assistant", target: "https://assistant-1.example.com" },
  { label: "Old portal", target: "portal.example.com", enabled: false },
];

export const answers: Answers = {
  mcpServers: {
    list: () => ok(servers),
    listAll: () => ok(servers),
    get: ({ uuid }) => ok(servers.find((item) => item.uuid === uuid)),
    getOpenApi: () => NOT_IN_DEMO,
    icons: () => ({ icons: serverIcons, sites: {}, pending: false }),
  },
  tools: {
    getByMcpServerUuid: ({ mcpServerUuid }) => ok(toolsOf(mcpServerUuid)),
  },
  mcpCatalog: {
    featured: () => ({
      services: FEATURED_SERVICES.map(
        ({ id, title, category, websiteUrl, url }) => ({
          id,
          category,
          entry: catalogEntry({ id, name: id, title, websiteUrl }, url),
        }),
      ),
      refreshedAt: ago(12 * MINUTE),
      stdioAllowed: false,
    }),
    search: ({ search = "" }) => ({
      success: true,
      entries: registryEntries.filter(({ title, description }) =>
        `${title} ${description}`.toLowerCase().includes(search.toLowerCase()),
      ),
      nextCursor: null,
      stdioAllowed: false,
    }),
    icons: ({ ids }) => ({
      icons: Object.fromEntries(
        ids.flatMap((name) => {
          const file = logoFiles[`./logos/${name}.svg`];
          return file ? [[name, file]] : [];
        }),
      ),
      pending: false,
    }),
  },
  namespaces: {
    list: () => ok(namespaces),
    listAll: () => ok(namespaces),
    get: ({ uuid }) => {
      const found = namespaces[namespaceIndex(uuid)];
      if (!found) return { success: false, message: "Namespace not found" };
      return ok({
        ...found,
        servers: mounts[namespaceIndex(uuid)]!.map((item) => ({
          ...item,
          status: "ACTIVE" as const,
        })),
      });
    },
    getTools: ({ namespaceUuid }) => ok(toolsInNamespace(namespaceUuid)),
    // "engineering" includes "everyday"; nothing else is nested.
    getIncludes: ({ namespaceUuid }) => {
      const [everyday, engineering] = namespaces as [Namespace, Namespace];
      const outer = namespaceUuid === engineering.uuid;
      const inner = namespaceUuid === everyday.uuid;
      return ok({
        includes: outer ? [{ uuid: everyday.uuid, name: everyday.name }] : [],
        includedBy: inner
          ? [{ uuid: engineering.uuid, name: engineering.name }]
          : [],
        ancestors: inner ? [engineering.uuid] : [],
        inheritedServers: outer
          ? mounts[0]!.map((item) => ({
              serverUuid: item.uuid,
              from: [everyday.name],
              offInIncluded: false,
            }))
          : [],
      });
    },
    listWeights: () =>
      ok(
        namespaces.map((item, n) => {
          const all = toolsInNamespace(item.uuid);
          const served = all.filter((tool) => tool.status === "ACTIVE");
          const lean = isLean(endpoints[n]!.uuid);
          return {
            namespaceUuid: item.uuid,
            tools: all.length,
            servedTools: served.length,
            servedChars: chars(served),
            servers: mounts[n]!.map((mounted) => {
              const own = served.filter((t) => t.serverUuid === mounted.uuid);
              return {
                serverUuid: mounted.uuid,
                serverName: mounted.name,
                tools: toolsOf(mounted.uuid).length,
                servedTools: own.length,
                servedChars: chars(own),
              };
            }),
            endpoints: [
              {
                endpointUuid: endpoints[n]!.uuid,
                endpointName: endpoints[n]!.name,
                lean,
                listedTools: lean ? 4 : served.length,
                listedChars: lean ? 1800 : chars(served),
              },
            ],
          };
        }),
      ),
  },
  endpoints: {
    list: () => ok(endpoints),
    listAll: () => ok(endpoints),
    get: ({ uuid }) => ok(endpoints.find((item) => item.uuid === uuid)),
  },
  endpointPresentation: {
    get: ({ endpoint_uuid }) =>
      ok({
        endpoint_uuid,
        title: null,
        instructions: null,
        tool_listing: isLean(endpoint_uuid)
          ? ("lean" as const)
          : ("full" as const),
        omit_output_schemas: false,
        favorite_count: 0,
        pinned_tools: isLean(endpoint_uuid) ? ["code-forge__search_code"] : [],
        updated_at: null,
        effective: { presentation_enabled: true, lean_enabled: true },
      }),
  },
  endpointSkills: {
    get: ({ endpoint_uuid }) =>
      ok({
        endpoint_uuid,
        enabled: false,
        directory: null,
        updated_at: null,
        root_configured: false,
        skills: [],
        problems: [],
      }),
  },
  apiKeys: {
    list: () => ({ apiKeys: apiKeys.filter((key) => key.user_id === me.id) }),
    listAll: () => ({ apiKeys }),
    getGlobalIpPolicy: () => ({
      mode: "audit",
      allowed_cidrs: ["192.0.2.0/24"],
      problems: [],
      kill_switch_active: false,
    }),
  },
  oauth: {
    get: () => ({ success: false, message: "No OAuth session" }),
    reauthNeeded: () => ({ mcp_server_uuids: [servers[5]!.uuid] }),
    status: ({ mcp_server_uuid }) => {
      const needsReauth = mcp_server_uuid === servers[5]!.uuid;
      return {
        authorized: needsReauth,
        needs_reauth: needsReauth,
        loopback: false,
        pending: false,
        expires_at: null,
        has_refresh_token: false,
      };
    },
  },
  oauthClients: {
    list: () => ({ clients: oauthClients }),
    getLocalAutoApproval: () => ({ enabled: true, registration_off: false }),
    getAllowedRedirects: () => ({
      source: "saved",
      entries: allowedRedirects,
      platforms: REDIRECT_PLATFORMS.map((platform) => ({
        ...platform,
        targets: [...platform.targets],
        state: platformState(platform, allowedRedirects),
      })),
    }),
  },
  oauthTokens: {
    list: () => ({
      tokens: users
        .filter((user) => user.active_oauth_token_count > 0)
        .map((user, n) => ({
          user_id: user.id,
          user_email: user.email,
          access_token_last4: `de0${n}`,
          client_id: oauthClients[0]!.client_id,
          client_name: oauthClients[0]!.client_name,
          client_approval_status: "approved",
          scope: "admin",
          created_at: ago((n + 1) * 5 * MINUTE),
          expires_at: new Date(now + (55 - n * 5) * MINUTE).toISOString(),
          has_refresh_token: true,
          refresh_token_expires_at: new Date(now + 30 * DAY).toISOString(),
        })),
    }),
  },
  users: {
    list: () => ({ users, total: users.length }),
    previewDelete: ({ user_id }) => {
      const user = users.find((item) => item.id === user_id);
      return {
        found: user !== undefined,
        email: user?.email ?? null,
        impact: {
          own_namespaces: 0,
          own_endpoints: 0,
          own_mcp_servers: 0,
          own_api_keys: user?.active_api_key_count ?? 0,
          other_users_endpoints: 0,
          other_users_api_keys: 0,
          sessions: user?.active_session_count ?? 0,
          oauth_tokens: user?.active_oauth_token_count ?? 0,
          m365_tokens: 0,
        },
      };
    },
  },
  accessGroups: {
    list: () => ok(groups.map(groupSummary)),
    get: ({ uuid }) => {
      const group = groups.find((item) => item.uuid === uuid);
      if (!group) return { success: false, message: "Group not found" };
      return ok({
        ...groupSummary(group),
        members: group.members.map(({ id: user_id, name, email, role }) => ({
          user_id,
          name,
          email,
          role,
        })),
        endpoints: group.endpoints.map((item) => ({
          ...gate(item),
          name: item.name,
        })),
      });
    },
    listEndpoints: () =>
      ok(
        endpoints.map((item) => ({
          uuid: item.uuid,
          name: item.name,
          restricted: isRestricted(item),
        })),
      ),
    getEndpointAccess: ({ endpoint_uuid }) => {
      const found = endpoints.find((item) => item.uuid === endpoint_uuid);
      if (!found) return { success: false, message: "Endpoint not found" };
      return ok({
        ...gate(found),
        groups: groups
          .filter((group) => group.endpoints.includes(found))
          .map(groupSummary),
      });
    },
  },
  config: {
    getAuthProviders: () => [],
    getBasicAuthDisabled: () => false,
    getSignupDisabled: () => true,
    getSsoSignupDisabled: () => true,
    getMcpResetTimeoutOnProgress: () => true,
    getMcpTimeout: () => 60_000,
    getMcpMaxTotalTimeout: () => 60_000,
    getMcpMaxAttempts: () => 3,
    getSessionLifetime: () => null,
  },
  logs: {
    get: () => ({ success: true, data: logs, totalCount: logs.length }),
    history: (input) => {
      const matches = logs
        .filter(
          (log) =>
            log.category !== "tool_call" &&
            (!input.category || log.category === input.category) &&
            (!input.level || log.level === input.level) &&
            (!input.serverName || log.serverName === input.serverName) &&
            (!input.search || log.message.includes(input.search)),
        )
        .map((log, n) => ({
          uuid: id(7, n + 1),
          occurredAt: log.timestamp,
          category: log.category,
          level: log.level,
          serverUuid: log.serverUuid ?? null,
          serverName: log.serverName,
          clientName: log.clientName ?? null,
          sessionId: log.sessionId ?? null,
          message: `${log.message}: ${log.error}`,
          metadata: null,
        }))
        .reverse();
      return {
        success: true,
        data: matches,
        nextCursor: null,
        serverNames: ["legacy-crm"],
      };
    },
  },
};
