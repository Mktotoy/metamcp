/**
 * From a document source to what the builder needs: the parsed document, its
 * compiled tools and its declared base URL. Errors are ClientSafeError with a
 * short reason, since the admin needs to know why a document was refused.
 */
import { ClientSafeError } from "@/lib/client-safe-error";

import { suggestAuth } from "./auth";
import { declaredBaseUrl } from "./base-url";
import { compileTools, hasRemotePaths } from "./operations";
import { fetchSpecText } from "./spec-fetch";
import { parseSpecText } from "./spec-parse";
import type { CompiledTool } from "./types";

export interface LoadedSpec {
  title: string;
  baseUrl?: string;
  tools: CompiledTool[];
  auth?: ReturnType<typeof suggestAuth>;
}

export async function loadSpec(source: {
  specUrl?: string;
  specText?: string;
}): Promise<LoadedSpec> {
  const url = source.specUrl?.trim() || undefined;
  let text = source.specText?.trim();
  try {
    if (!text && url) text = await fetchSpecText(url);
    const doc = parseSpecText(text ?? "");
    const info = (doc.info as Record<string, unknown> | undefined) ?? {};
    const tools = compileTools(doc);
    if (tools.length === 0) {
      throw new Error(
        hasRemotePaths(doc)
          ? "Its paths are in other files, which are not fetched. Bundle it into one file first (npx @redocly/cli bundle)"
          : "The document has no operations",
      );
    }
    return {
      title: typeof info.title === "string" ? info.title : "API",
      baseUrl: declaredBaseUrl(doc, url),
      tools,
      auth: suggestAuth(doc),
    };
  } catch (error) {
    if (error instanceof ClientSafeError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new ClientSafeError(
      `OpenAPI document refused: ${reason.slice(0, 300)}`,
    );
  }
}
