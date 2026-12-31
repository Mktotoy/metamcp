/**
 * The servers whose backend refuses the credentials the gateway presents, for
 * the "to reconnect" state of the servers page and the sign-in links offered to
 * MCP clients (reconnect-offers.ts). Nothing reads it to route, gate or retry
 * anything. In memory, so a gateway restart clears it
 * and the connects at startup fill it again.
 *
 * Two phases, because a connection proves less than a listing. Some backends
 * accept `initialize` with no credentials and refuse what follows: for them a
 * successful connect must not clear the state, only a served tool list does.
 */
type Phase = "connect" | "session";

class RefusedCredentials {
  private readonly phases = new Map<string, Phase>();

  /** The backend answered a connect, or dropped a session, with HTTP 401/403. */
  note(serverUuid: string, phase: Phase): void {
    this.phases.set(serverUuid, phase);
  }

  /** A connect succeeded: answers a refused connect, not a refused session. */
  connected(serverUuid: string): void {
    if (this.phases.get(serverUuid) === "connect") {
      this.phases.delete(serverUuid);
    }
  }

  /** The backend served its tools, or was given a new authorization. */
  clear(serverUuid: string): void {
    this.phases.delete(serverUuid);
  }

  has(serverUuid: string): boolean {
    return this.phases.has(serverUuid);
  }

  isEmpty(): boolean {
    return this.phases.size === 0;
  }
}

export const refusedCredentials = new RefusedCredentials();
