import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/utils/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../db/repositories", () => ({ oauthRepository: {} }));
const { config, emitAdminEvent } = vi.hoisted(() => ({
  config: { getConfig: vi.fn(), setConfig: vi.fn() },
  emitAdminEvent: vi.fn(),
}));
vi.mock("../lib/config.service", () => ({ configService: config }));
vi.mock("../lib/audit/admin-event", () => ({ emitAdminEvent }));

import { loadLocalAutoApproval } from "../lib/local-auto-approval";
import {
  isLocalAutoApprovalEnabled,
  setLocalAutoApproval,
} from "../routers/oauth/local-auto-approval";
import { configImplementations } from "./config.impl";
import { oauthClientsImplementations as impl } from "./oauth-clients.impl";

beforeEach(() => {
  vi.resetAllMocks();
  setLocalAutoApproval(false);
});

describe("automatic approval switch", () => {
  it.each([
    [undefined, false],
    ["false", false],
    ["TRUE", false],
    ["true", true],
  ])("reads a stored %j as %j", async (stored, expected) => {
    setLocalAutoApproval(!expected);
    config.getConfig.mockResolvedValue(stored);
    await loadLocalAutoApproval();
    expect(isLocalAutoApprovalEnabled()).toBe(expected);
  });

  it("applies at once and is audited with both values", async () => {
    expect(await impl.setLocalAutoApproval({ enabled: true })).toEqual({
      enabled: true,
      registration_off: false,
    });
    expect(config.setConfig.mock.calls[0].slice(0, 2)).toEqual([
      "OAUTH_AUTO_APPROVE_LOCAL_CLIENTS",
      "true",
    ]);
    expect(isLocalAutoApprovalEnabled()).toBe(true);
    expect(emitAdminEvent.mock.calls[0][1]).toMatchObject({
      action: "config.oauth_auto_approve_local.set",
      detail: { old_value: false, new_value: true },
    });
  });

  it("stays as it was when the write fails", async () => {
    config.setConfig.mockRejectedValue(new Error("down"));
    await expect(
      impl.setLocalAutoApproval({ enabled: true }),
    ).rejects.toThrow();
    expect(isLocalAutoApprovalEnabled()).toBe(false);
  });

  it("cannot be set through the generic config procedure", async () => {
    await expect(
      configImplementations.setConfig({
        key: "OAUTH_AUTO_APPROVE_LOCAL_CLIENTS",
        value: "true",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(config.setConfig).not.toHaveBeenCalled();
  });
});
