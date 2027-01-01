/**
 * Automatic approval of self-registered clients with local callbacks: the
 * "Approve local applications automatically" switch of the OAuth Clients page.
 *
 * Off unless an administrator turned it on. While it is on, a registration
 * that passes every check of `POST /oauth/register` (loopback callbacks only)
 * is stored approved. Each person still signs in, consents and proves PKCE.
 * OAUTH_DCR_MODE=off wins: nothing is registered at all.
 *
 * The endpoint is anonymous, so what it can leave behind is bounded: an
 * automatically approved client nobody has consented to yet carries
 * `unused_expires_at`. At most LOCAL_AUTO_APPROVAL_MAX_UNUSED of them stand at
 * once (past that, a registration waits as pending), and the cleanup deletes
 * each one at that time. The first consent clears the date, and the client is
 * then kept like any other approved one.
 *
 * Free of the database, like ./redirect-targets: the saved value reaches it
 * through lib/local-auto-approval.ts.
 */
export const LOCAL_AUTO_APPROVAL_MAX_UNUSED = 20;

/** How long an automatically approved client may wait for a first consent. */
export const LOCAL_AUTO_APPROVAL_UNUSED_MS = 24 * 60 * 60 * 1000;

let enabled = false;

export function setLocalAutoApproval(value: boolean): void {
  enabled = value;
}

export function isLocalAutoApprovalEnabled(): boolean {
  return enabled;
}
