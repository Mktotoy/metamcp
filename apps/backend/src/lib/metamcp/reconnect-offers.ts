/**
 * Tells an MCP client which servers of its endpoint are signed out, with the
 * link that signs each one in again. A client connected straight to such a
 * server would offer that itself; behind the gateway it only sees tools
 * missing.
 *
 * The link opens a page of the admin UI (`/reconnect/:uuid`). It carries no
 * credential and starts nothing: the page asks for a gateway session, and the
 * person starts the sign-in from there. So a link that leaks out of a chat
 * gives nothing away.
 *
 * Only an administrator is told, and only about servers they may sign in to:
 * nobody else could use the link, and a member must not learn the name of a
 * server the namespace hides from them.
 *
 * What reads the database is imported when needed, so the proxy that imports this
 * keeps a module graph without a database.
 */
import {
  type CallToolResult,
  McpError,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { McpServerStatusEnum, McpServerTypeEnum } from "@repo/zod-types";

import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

import { gatewayPageBase } from "../oauth-upstream/meta";
import { classifyBackendAuthRejection } from "./backend-auth-rejection";
import {
  BACKEND_UNAVAILABLE,
  isBackendUnavailableError,
} from "./backend-unavailable";
import { getCallerContext } from "./caller-context-store";
import { refusedCredentials } from "./refused-credentials";
import { parseToolName, sanitizeName } from "./tool-name-parser";

export interface ReconnectOffer {
  name: string;
  url: string;
}

/** Holds no `__`, so no server's tool can have this name. */
export const RECONNECT_TOOL = "reconnect_servers";

/**
 * The signed-out servers of the namespace the current caller can sign in to
 * again. Never rejects: an offer is a courtesy, and failing to make one must
 * not fail the request it would have been added to.
 */
export async function reconnectOffers(
  namespaceUuid: string,
): Promise<ReconnectOffer[]> {
  const caller = getCallerContext();
  const userId = caller?.actsAsUserId ?? caller?.userId;
  if (!userId) return [];
  try {
    const { oauthSessionsRepository } = await import(
      "../../db/repositories/oauth-sessions.repo"
    );
    const needReauth = new Set(
      await oauthSessionsRepository.listNeedingReauth(),
    );
    if (needReauth.size === 0 && refusedCredentials.isEmpty()) return [];

    const { getNamespaceServerStates } = await import("./fetch-metamcp");
    const signedOut = (await getNamespaceServerStates(namespaceUuid)).filter(
      (state) =>
        state.mountStatus === McpServerStatusEnum.enum.ACTIVE &&
        (needReauth.has(state.uuid) || refusedCredentials.has(state.uuid)),
    );
    if (signedOut.length === 0) return [];

    const { usersRepository } = await import(
      "../../db/repositories/users.repo"
    );
    if ((await usersRepository.findRoleById(userId)) !== "admin") return [];

    const { mcpServersRepository } = await import(
      "../../db/repositories/mcp-servers.repo"
    );
    const offers: ReconnectOffer[] = [];
    for (const { uuid, name } of signedOut) {
      const server = await mcpServersRepository.findByUuid(uuid);
      if (!server || server.type === McpServerTypeEnum.enum.STDIO) continue;
      if (server.user_id && server.user_id !== userId) continue;
      offers.push({ name, url: `${gatewayPageBase()}/reconnect/${uuid}` });
    }
    return offers.sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    logger.warn(
      `Could not read which servers of namespace ${namespaceUuid} are signed out:`,
      describeDbError(error),
    );
    return [];
  }
}

/** The offer for the server a tool name belongs to, by its prefix. */
export function offerForTool(
  offers: readonly ReconnectOffer[],
  toolName: string,
): ReconnectOffer | undefined {
  const prefix = parseToolName(toolName)?.serverName;
  return prefix === undefined
    ? undefined
    : offers.find((offer) => sanitizeName(offer.name) === prefix);
}

/** A failed call that signing in again may fix. */
export function mayBeSignedOut(error: unknown): boolean {
  return (
    isBackendUnavailableError(error) ||
    classifyBackendAuthRejection(error)?.status === 401
  );
}

/** A listing that found no tool, only because of the servers in `offers`. */
export function onlySignedOutServersFailed(
  error: unknown,
  offers: readonly ReconnectOffer[],
): boolean {
  if (!(error instanceof McpError)) return false;
  const data = error.data as { code?: unknown; servers?: unknown } | undefined;
  if (data?.code !== BACKEND_UNAVAILABLE || !Array.isArray(data.servers)) {
    return false;
  }
  return (
    data.servers.length > 0 &&
    data.servers.every((name) => offers.some((offer) => offer.name === name))
  );
}

const listOf = (offers: readonly ReconnectOffer[]) =>
  offers.map(({ name, url }) => `- ${JSON.stringify(name)}: ${url}`).join("\n");

/** Added to an answer that is about something else. */
export function offersNote(offers: readonly ReconnectOffer[]): string {
  return `These servers are signed out, so their tools are missing here:\n${listOf(offers)}\nIf the task needs one of them, give the user its link to sign in again, and try again once they say it is done. Otherwise ignore this.`;
}

/** The answer to a call that failed because its server is signed out. */
export function signedOutResult({ name, url }: ReconnectOffer): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: `The server ${JSON.stringify(name)} is signed out, so the tool was not run. Give the user this link to sign in again, then retry the call once they say it is done: ${url}`,
      },
    ],
  };
}

/** Listed beside the real tools while a server is signed out. */
export function reconnectTool(offers: readonly ReconnectOffer[]): Tool {
  const names = offers.map(({ name }) => JSON.stringify(name)).join(", ");
  return {
    name: RECONNECT_TOOL,
    title: "Reconnect servers",
    description: `Get the links that sign these servers in again: ${names}. They are signed out, so their tools are missing from this list. Use it when the user asks for something one of them does, or asks to reconnect it.`,
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  };
}

export function reconnectToolResult(
  offers: readonly ReconnectOffer[],
): CallToolResult {
  const text =
    offers.length === 0
      ? "No server that you can sign in to is signed out. If a tool is still missing, list the tools again."
      : `Give the user these links to sign in again:\n${listOf(offers)}\nOnce they say it is done, list the tools again and carry on.`;
  return { content: [{ type: "text", text }] };
}
