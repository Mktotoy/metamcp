import {
  DatabaseOAuthSession,
  OAuthSessionCreateInput,
  OAuthSessionUpdateInput,
} from "@repo/zod-types";
import { eq, sql } from "drizzle-orm";

import {
  openClientInformation,
  openTokens,
  sealClientInformation,
  sealTokens,
} from "@/lib/oauth-upstream/session-crypto";

import { db } from "../index";
import { oauthSessionsTable } from "../schema";
import type { DbExecutor } from "./db-executor";

/** Decrypt the credentials of a row read from the table. */
function openSession<T extends DatabaseOAuthSession | undefined>(row: T): T {
  if (!row) return row;
  return {
    ...row,
    tokens: openTokens(row.tokens),
    client_information: openClientInformation(row.client_information),
  };
}

export class OAuthSessionsRepository {
  /** Servers whose refresh was refused and that need a new consent. Reads only. */
  async listNeedingReauth(): Promise<string[]> {
    const rows = await db
      .select({ uuid: oauthSessionsTable.mcp_server_uuid })
      .from(oauthSessionsTable)
      .where(
        sql`${oauthSessionsTable.client_information}->'metamcp'->>'needs_reauth' = 'true'`,
      );
    return rows.map((row) => row.uuid);
  }

  /**
   * The session whose pending server-side authorization carries `state`
   * (see lib/oauth-upstream/flow.ts). State is high-entropy and single-use.
   */
  async findByPendingState(
    state: string,
  ): Promise<DatabaseOAuthSession | undefined> {
    const [session] = await db
      .select()
      .from(oauthSessionsTable)
      .where(
        sql`${oauthSessionsTable.client_information}->'metamcp'->'pending'->>'state' = ${state}`,
      )
      .limit(1);
    return openSession(session);
  }

  async findByMcpServerUuid(
    mcpServerUuid: string,
  ): Promise<DatabaseOAuthSession | undefined> {
    const [session] = await db
      .select()
      .from(oauthSessionsTable)
      .where(eq(oauthSessionsTable.mcp_server_uuid, mcpServerUuid))
      .limit(1);

    return openSession(session);
  }

  async create(input: OAuthSessionCreateInput): Promise<DatabaseOAuthSession> {
    const [createdSession] = await db
      .insert(oauthSessionsTable)
      .values({
        mcp_server_uuid: input.mcp_server_uuid,
        ...(input.client_information && {
          client_information: sealClientInformation(input.client_information),
        }),
        ...(input.tokens && { tokens: sealTokens(input.tokens) }),
        ...(input.code_verifier && { code_verifier: input.code_verifier }),
      })
      .returning();

    return openSession(createdSession);
  }

  async update(
    input: OAuthSessionUpdateInput,
  ): Promise<DatabaseOAuthSession | undefined> {
    const [updatedSession] = await db
      .update(oauthSessionsTable)
      .set({
        ...(input.client_information && {
          client_information: sealClientInformation(input.client_information),
        }),
        ...(input.tokens && { tokens: sealTokens(input.tokens) }),
        ...(input.code_verifier && { code_verifier: input.code_verifier }),
        updated_at: sql`NOW()`,
      })
      .where(eq(oauthSessionsTable.mcp_server_uuid, input.mcp_server_uuid))
      .returning();

    return openSession(updatedSession);
  }

  async upsert(input: OAuthSessionUpdateInput): Promise<DatabaseOAuthSession> {
    // Check if session exists
    const existingSession = await this.findByMcpServerUuid(
      input.mcp_server_uuid,
    );

    if (existingSession) {
      // Update existing session
      const updatedSession = await this.update(input);
      if (!updatedSession) {
        throw new Error("Failed to update OAuth session");
      }
      return updatedSession;
    } else {
      // Create new session
      return await this.create(input);
    }
  }

  /**
   * Delete a server's stored upstream OAuth session. `executor` is the
   * caller's transaction when it holds one (a server update clears the session
   * in the transaction that moves the server, under the server row's lock);
   * omitted, the pool is used.
   */
  async deleteByMcpServerUuid(
    mcpServerUuid: string,
    executor?: DbExecutor,
  ): Promise<DatabaseOAuthSession | undefined> {
    const [deletedSession] = await (executor ?? db)
      .delete(oauthSessionsTable)
      .where(eq(oauthSessionsTable.mcp_server_uuid, mcpServerUuid))
      .returning();

    return deletedSession;
  }
}

export const oauthSessionsRepository = new OAuthSessionsRepository();
