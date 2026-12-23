/**
 * Which folder can be served, and what is served from it. Real folders in a
 * temporary root; the oracle is what the test wrote there.
 */
import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveSkillsDirectory, skillsRoot } from "./skills-root";
import { forgetSkills, REFRESH_MS, servedSkills } from "./skills-service";
import { tempSkillsRoot, writeSkill } from "./skills-test-support";

vi.mock("@/utils/logger", () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const ENDPOINT = { uuid: "e-1", name: "desk" };
let root: string;

beforeEach(async () => {
  root = await tempSkillsRoot();
  vi.stubEnv("MCP_SKILLS_ROOT", root);
  await writeSkill(path.join(root, "team"), "alpha");
});
afterEach(async () => {
  vi.useRealTimers();
  await forgetSkills(ENDPOINT.uuid);
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

describe("resolveSkillsDirectory", () => {
  it("resolves a folder inside the root", async () => {
    expect(await resolveSkillsDirectory("team")).toBe(path.join(root, "team"));
  });

  it.each(["..", "../etc", "team/../..", "/etc", ".hidden", "", ".", "a//b"])(
    "refuses %j as a path",
    async (directory) => {
      await expect(resolveSkillsDirectory(directory)).rejects.toThrow(
        "not valid",
      );
    },
  );

  it("refuses a link that leads outside the root", async () => {
    const outside = await tempSkillsRoot();
    try {
      await symlink(outside, path.join(root, "escape"));
      await expect(resolveSkillsDirectory("escape")).rejects.toThrow(
        "outside the skills root",
      );
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("refuses a missing folder and a file, without naming the server path", async () => {
    await writeFile(path.join(root, "file"), "x");
    for (const directory of ["missing", "file"]) {
      const error = await resolveSkillsDirectory(directory).catch((e) => e);
      expect(error.message).toBe("The folder was not found.");
    }
  });

  it.each(["", "relative/root"])(
    "has no root when MCP_SKILLS_ROOT is %j",
    async (value) => {
      vi.stubEnv("MCP_SKILLS_ROOT", value);
      expect(skillsRoot()).toBeUndefined();
      await expect(resolveSkillsDirectory("team")).rejects.toThrow("not set");
    },
  );
});

describe("servedSkills", () => {
  it("serves the folder's skills and reports the one it leaves out", async () => {
    await mkdir(path.join(root, "team", "broken"));
    await writeFile(path.join(root, "team", "broken", "SKILL.md"), "no header");
    const { names, problems } = await servedSkills(ENDPOINT, "team");
    expect(names).toEqual(["alpha"]);
    expect(problems.join()).toContain("broken");
  });

  it("does not publish a skill that holds a link", async () => {
    await writeSkill(path.join(root, "team"), "linked");
    await symlink("/etc/hostname", path.join(root, "team", "linked", "host"));
    const { names } = await servedSkills(ENDPOINT, "team");
    expect(names).toEqual(["alpha"]);
  });

  it("shares one load between concurrent first requests", async () => {
    const [a, b] = await Promise.all([
      servedSkills(ENDPOINT, "team"),
      servedSkills(ENDPOINT, "team"),
    ]);
    expect(a.handler).toBe(b.handler);
  });

  it("sees a new skill after the refresh interval, not before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await servedSkills(ENDPOINT, "team");
    await writeSkill(path.join(root, "team"), "beta");
    expect((await servedSkills(ENDPOINT, "team")).names).toEqual(["alpha"]);
    vi.setSystemTime(Date.now() + REFRESH_MS);
    expect((await servedSkills(ENDPOINT, "team")).names).toEqual([
      "alpha",
      "beta",
    ]);
  });

  it("follows a change of folder", async () => {
    await writeSkill(path.join(root, "other"), "gamma");
    await servedSkills(ENDPOINT, "team");
    expect((await servedSkills(ENDPOINT, "other")).names).toEqual(["gamma"]);
  });
});
