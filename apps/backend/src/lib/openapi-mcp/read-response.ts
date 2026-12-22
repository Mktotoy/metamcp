/** Turn an upstream HTTP response into an MCP tool result. */
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

// Caps so a large payload cannot flood the model's context.
const MAX_TEXT = 50_000;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MIN_REDACTED = 6;

const TEXTUAL =
  /^text\/|[/+](json|xml|yaml|x-yaml|javascript|x-ndjson|x-www-form-urlencoded)$/;
const IMAGE = /^image\/(png|jpeg|gif|webp)$/;

/** Some APIs echo the request: the credential must not reach the model. */
export const redact = (text: string, secrets: string[]): string =>
  secrets
    .filter((s) => s.length >= MIN_REDACTED)
    .reduce((t, s) => t.replaceAll(s, "[redacted]"), text);

export async function readResponse(
  response: Response,
  secrets: string[],
): Promise<CallToolResult> {
  const isError = !response.ok;
  const status = `HTTP ${response.status}`;
  const type = (response.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!type || TEXTUAL.test(type)) {
    let text = redact(await response.text(), secrets);
    if (text.length > MAX_TEXT)
      text = `${text.slice(0, MAX_TEXT)}\n…(truncated, ${text.length} characters in all: narrow the request)`;
    return { content: [{ type: "text", text: `${status}\n${text}` }], isError };
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (IMAGE.test(type) && bytes.length <= MAX_IMAGE_BYTES) {
    return {
      content: [
        { type: "text", text: status },
        { type: "image", data: bytes.toString("base64"), mimeType: type },
      ],
      isError,
    };
  }
  return {
    content: [
      {
        type: "text",
        text: `${status}\nBinary response not shown: ${type}, ${bytes.length} bytes`,
      },
    ],
    isError,
  };
}
