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
