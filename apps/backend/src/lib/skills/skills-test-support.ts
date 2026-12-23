import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/** Test support only: a skills root in a temporary folder, and its skills. */
export const tempSkillsRoot = () =>
  mkdtemp(path.join(tmpdir(), "skills-root-"));

export async function writeSkill(
  folder: string,
  name: string,
  body = "Do it.",
): Promise<void> {
  await mkdir(path.join(folder, name, "references"), { recursive: true });
  await writeFile(
    path.join(folder, name, "SKILL.md"),
    `---\nname: ${name}\ndescription: The ${name} skill\n---\n\n${body}\n`,
  );
  await writeFile(path.join(folder, name, "references", "GUIDE.md"), "Guide\n");
}

let nextId = 0;

/** One request of MCP revision 2026-07-28, as a modern client sends it. */
export function modernRequest(
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): RequestInit {
  const name = params.uri ?? params.name;
  return {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(typeof name === "string" ? { "mcp-name": name } : {}),
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: ++nextId,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  };
}
