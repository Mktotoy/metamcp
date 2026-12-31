import { ConfigKeyEnum } from "@repo/zod-types";
import { z } from "zod";

import logger from "@/utils/logger";

import { configService } from "../config.service";

const KEY = ConfigKeyEnum.enum.MCP_SERVER_ICON_SITES;

/** Server uuid to the site an administrator chose for its icon. */
export async function readIconSites(): Promise<Record<string, string>> {
  const row = await configService.getConfig(KEY);
  if (!row) return {};
  try {
    return z.record(z.string(), z.string()).parse(JSON.parse(row));
  } catch {
    logger.error(`stored ${KEY} is not valid; read as empty`);
    return {};
  }
}

/** Replace one site. `existing` are the servers left: the rest is dropped. */
export async function saveIconSite(
  uuid: string,
  site: string | null,
  existing: ReadonlySet<string>,
): Promise<void> {
  const sites = Object.entries(await readIconSites()).filter(
    ([id]) => id !== uuid && existing.has(id),
  );
  if (site) sites.push([uuid, site]);
  await configService.setConfig(
    KEY,
    JSON.stringify(Object.fromEntries(sites)),
    "Sites MCP server icons are taken from",
  );
}
