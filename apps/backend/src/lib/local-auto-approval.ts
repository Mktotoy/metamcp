import { ConfigKeyEnum } from "@repo/zod-types";

import { setLocalAutoApproval } from "../routers/oauth/local-auto-approval";
import { configService } from "./config.service";

const KEY = ConfigKeyEnum.enum.OAUTH_AUTO_APPROVE_LOCAL_CLIENTS;

/**
 * Read the switch before the gateway listens; saveLocalAutoApproval keeps the
 * copy current after that (this process is the only writer). Anything but an
 * exact "true" is off.
 */
export async function loadLocalAutoApproval(): Promise<void> {
  setLocalAutoApproval((await configService.getConfig(KEY)) === "true");
}

export async function saveLocalAutoApproval(enabled: boolean): Promise<void> {
  await configService.setConfig(
    KEY,
    String(enabled),
    "Whether self-registered OAuth clients with local callbacks are approved automatically",
  );
  setLocalAutoApproval(enabled);
}
