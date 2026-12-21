/**
 * Read an OpenAPI document from a URL, through the same guarded fetch the
 * gateway uses for its backends (address checks, redirect re-validation,
 * size and time caps). Private addresses are allowed: an admin may describe
 * an API that lives on the LAN.
 */
import { createGuardedFetch } from "@/lib/metamcp/url-guard";

const MAX_SPEC_BYTES = 5 * 1024 * 1024;

export async function fetchSpecText(url: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Invalid document URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("The document URL must be http(s)");
  }
  const guarded = createGuardedFetch({
    allowPrivateAddresses: true,
    refuseCrossOriginRedirect: false,
    maxResponseBytes: MAX_SPEC_BYTES,
  });
  const response = await guarded(parsed.toString(), {
    headers: { accept: "application/json, application/yaml, text/yaml, */*" },
  });
  if (!response.ok) {
    throw new Error(`The document URL answered HTTP ${response.status}`);
  }
  return response.text();
}

export const upstreamApiFetch = () =>
  createGuardedFetch({
    allowPrivateAddresses: true,
    refuseCrossOriginRedirect: true,
  });
