/**
 * At-rest encryption of the upstream OAuth credentials kept in
 * `oauth_sessions` (access/refresh tokens and a client_secret).
 *
 * It reuses the AES-256-GCM envelope and the KEK of the M365 broker and of the
 * server bearer tokens (`lib/m365/crypto.ts`, `M365_TOKEN_KEK`), bound to its
 * own context so a ciphertext cannot be replayed into another column.
 *
 * Shapes, chosen so no schema change is needed:
 *  - `tokens` (jsonb) is stored as `{ "enc": "enc:v1:<envelope of the JSON>" }`;
 *  - `client_information.client_secret` is stored as `enc:v1:<envelope>`.
 * Legacy plaintext rows still read back unchanged and are sealed on next write.
 * Without a KEK, values are written in clear (and a warning is logged once):
 * the gateway keeps working, as it did before this change.
 */
import { getTokenKek } from "@/lib/m365/config";
import { decryptRefreshToken, encryptRefreshToken } from "@/lib/m365/crypto";
import logger from "@/utils/logger";

const PREFIX = "enc:v1:";
const CONTEXT = "metamcp.oauth_sessions";

let warnedNoKek = false;

function seal(plaintext: string): string {
  const kek = getTokenKek();
  if (!kek) {
    if (!warnedNoKek) {
      warnedNoKek = true;
      logger.warn(
        "M365_TOKEN_KEK is not set: upstream OAuth tokens are stored in clear.",
      );
    }
    return plaintext;
  }
  return PREFIX + encryptRefreshToken(plaintext, kek.kek, kek.kekId, CONTEXT);
}

function open(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored;
  const kek = getTokenKek();
  if (!kek) {
    throw new Error(
      "Upstream OAuth credential is encrypted but M365_TOKEN_KEK is not set",
    );
  }
  return decryptRefreshToken(stored.slice(PREFIX.length), kek.kek, CONTEXT);
}

type Json = Record<string, unknown>;

/** Seal a tokens object for the jsonb column. */
export function sealTokens<T extends object>(tokens: T): T {
  const sealed = seal(JSON.stringify(tokens));
  if (!sealed.startsWith(PREFIX)) return tokens;
  return { enc: sealed } as unknown as T;
}

/** Open a stored tokens value (sealed or legacy plaintext). */
export function openTokens<T>(stored: T | null): T | null {
  if (!stored) return stored;
  const enc = (stored as Json).enc;
  if (typeof enc !== "string") return stored;
  try {
    return JSON.parse(open(enc)) as T;
  } catch (error) {
    logger.error("Cannot decrypt stored upstream OAuth tokens:", error);
    return null;
  }
}

/** Seal the client_secret inside a client_information object, if any. */
export function sealClientInformation<T extends object>(info: T): T {
  const secret = (info as Json).client_secret;
  if (typeof secret !== "string" || secret.startsWith(PREFIX)) return info;
  return { ...info, client_secret: seal(secret) };
}

/** Open the client_secret inside a stored client_information object. */
export function openClientInformation<T>(stored: T | null): T | null {
  if (!stored) return stored;
  const secret = (stored as Json).client_secret;
  if (typeof secret !== "string" || !secret.startsWith(PREFIX)) return stored;
  try {
    return { ...stored, client_secret: open(secret) };
  } catch (error) {
    logger.error("Cannot decrypt a stored upstream client_secret:", error);
    const { client_secret: _dropped, ...rest } = stored as Json;
    return rest as T;
  }
}
