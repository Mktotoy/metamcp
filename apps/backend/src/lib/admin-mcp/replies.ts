import { TRPCError } from "@trpc/server";

import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

/** A refusal the caller may read; any other error is masked. */
export class Refused extends Error {}

/** The data of a tRPC reply, or its own message when it reports a failure. */
export function dataOf<T>(reply: {
  success: boolean;
  data?: T;
  message?: string;
}): T {
  if (!reply.success || reply.data === undefined) {
    throw new Refused(reply.message ?? "Request failed");
  }
  return reply.data;
}

/** The tool result of `run`: its value as JSON, or the refusal it threw. */
export async function answer(run: () => Promise<Record<string, unknown>>) {
  try {
    const text = JSON.stringify(await run());
    return { content: [{ type: "text" as const, text }] };
  } catch (error) {
    const readable =
      error instanceof Refused ||
      (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR");
    if (!readable) {
      logger.error("Admin MCP tool failed:", describeDbError(error));
    }
    const text = readable ? error.message : "Internal error";
    return { content: [{ type: "text" as const, text }], isError: true };
  }
}
