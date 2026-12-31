import {
  type AllowedRedirect,
  AllowedRedirectSchema,
  ConfigKeyEnum,
} from "@repo/zod-types";
import { z } from "zod";

import logger from "@/utils/logger";

import { setSavedRedirects } from "../routers/oauth/redirect-targets";
import { configService } from "./config.service";

/**
 * Written before the address of a switched-off entry. A version of the gateway
 * that does not know the switch reads an address no callback can equal, so a
 * rollback never turns the entry back on.
 */
const OFF = "off:";

const toStored = ({ label, target, enabled }: AllowedRedirect) => ({
  label,
  target: enabled === false ? OFF + target : target,
});

const fromStored = ({ label, target }: AllowedRedirect): AllowedRedirect =>
  target.startsWith(OFF)
    ? { label, target: target.slice(OFF.length), enabled: false }
    : { label, target };

const KEY = ConfigKeyEnum.enum.OAUTH_ALLOWED_REDIRECTS;

/**
 * Read the administrator's callback list and hand it to the redirect
 * validator. Runs once, before the gateway listens; saveRedirectAllowlist keeps
 * the copy current after that (this process is the only writer). A failed read
 * throws and stops the start, rather than falling back to the environment.
 *
 * An unreadable row counts as an empty list (local callbacks only), never as
 * "nothing saved", which would bring back the wider environment list.
 */
export async function loadRedirectAllowlist(): Promise<void> {
  const row = await configService.getConfig(KEY);
  let entries: AllowedRedirect[] | null = null;
  if (row !== undefined && row !== null) {
    try {
      entries = z
        .array(AllowedRedirectSchema)
        .parse(JSON.parse(row))
        .map(fromStored);
    } catch {
      logger.error(`stored ${KEY} is not a valid list; read as empty`);
      entries = [];
    }
  }
  setSavedRedirects(entries);
}

export async function saveRedirectAllowlist(
  entries: AllowedRedirect[],
): Promise<void> {
  await configService.setConfig(
    KEY,
    JSON.stringify(entries.map(toStored)),
    "OAuth callback addresses hosted clients may use",
  );
  setSavedRedirects(entries);
}
