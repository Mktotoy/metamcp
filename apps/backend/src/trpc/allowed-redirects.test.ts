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

import { loadRedirectAllowlist } from "../lib/redirect-allowlist";
import { setSavedRedirects } from "../routers/oauth/redirect-targets";
import { isAllowedRedirectUri } from "../routers/oauth/utils";
import { oauthClientsImplementations as impl } from "./oauth-clients.impl";

beforeEach(() => {
  vi.resetAllMocks();
  setSavedRedirects(null);
});

describe("allowed redirects", () => {
  it("shows the built-in hosts until a list is saved", async () => {
    const list = await impl.getAllowedRedirects();
    expect(list.source).toBe("default");
    expect(list.entries.map((entry) => entry.target)).toContain("claude.ai");
  });

  it("saves a normalized list without duplicates, enforces and audits it", async () => {
    const list = await impl.setAllowedRedirects({
      entries: [
        { label: "Mine", target: "https://A.example/cb" },
        { label: "Again", target: "https://a.example/cb" },
      ],
    });
    const saved = [{ label: "Mine", target: "https://a.example/cb" }];
    expect(list).toMatchObject({ source: "saved", entries: saved });
    expect(JSON.parse(config.setConfig.mock.calls[0][1])).toEqual(saved);
    expect(isAllowedRedirectUri("https://a.example/cb").ok).toBe(true);
    expect(isAllowedRedirectUri("https://claude.ai/cb").ok).toBe(false);
    expect(emitAdminEvent.mock.calls[0][1].detail).toEqual({
      added: ["https://a.example/cb"],
      removed: ["claude.ai", "claude.com", "anthropic.com"],
      count: 1,
    });
  });

  it("writes nothing when one address is invalid", async () => {
    await expect(
      impl.setAllowedRedirects({
        entries: [{ label: "", target: "http://a.example/cb" }],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(config.setConfig).not.toHaveBeenCalled();
  });

  it("keeps the list in force when the write fails", async () => {
    config.setConfig.mockRejectedValue(new Error("down"));
    await expect(impl.setAllowedRedirects({ entries: [] })).rejects.toThrow();
    expect((await impl.getAllowedRedirects()).source).toBe("default");
  });

  it("switches one platform, starting from the list in force", async () => {
    const on = await impl.setRedirectPlatform({ id: "mistral", enabled: true });
    expect(on.source).toBe("saved");
    expect(on.platforms.find((p) => p.id === "mistral")?.state).toBe("on");
    // The built-in hosts are kept.
    expect(isAllowedRedirectUri("https://claude.ai/cb").ok).toBe(true);
    await expect(
      impl.setRedirectPlatform({ id: "nobody", enabled: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("keeps a switched-off entry, unreadable to an older version", async () => {
    await impl.setAllowedRedirects({
      entries: [{ label: "Mine", target: "a.example", enabled: false }],
    });
    expect(isAllowedRedirectUri("https://a.example/cb").ok).toBe(false);
    expect(emitAdminEvent.mock.calls[0][1].detail.count).toBe(0);
    const stored = config.setConfig.mock.calls[0][1];
    expect(JSON.parse(stored)).toEqual([
      { label: "Mine", target: "off:a.example" },
    ]);

    config.getConfig.mockResolvedValue(stored);
    await loadRedirectAllowlist();
    expect((await impl.getAllowedRedirects()).entries).toEqual([
      { label: "Mine", target: "a.example", enabled: false },
    ]);
  });

  it("loads the stored list, and reads a damaged one as empty", async () => {
    config.getConfig.mockResolvedValue('[{"label":"","target":"b.example"}]');
    await loadRedirectAllowlist();
    expect(isAllowedRedirectUri("https://b.example/cb").ok).toBe(true);

    config.getConfig.mockResolvedValue("{broken");
    await loadRedirectAllowlist();
    expect(await impl.getAllowedRedirects()).toMatchObject({
      source: "saved",
      entries: [],
    });
  });
});
