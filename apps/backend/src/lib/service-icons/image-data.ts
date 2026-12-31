/**
 * Turns downloaded bytes into a `data:` image, or refuses them. The page's
 * policy only allows same-origin and `data:` images, and an SVG shown through
 * an <img> runs no script and loads nothing.
 */

/** Judged on the bytes: the type a server declares proves nothing. */
function imageType(bytes: Buffer): string | null {
  const starts = (signature: string, at = 0) =>
    bytes.subarray(at, at + signature.length).toString("latin1") === signature;

  if (starts("\x89PNG\r\n\x1a\n")) return "image/png";
  if (starts("\xff\xd8\xff")) return "image/jpeg";
  if (starts("GIF87a") || starts("GIF89a")) return "image/gif";
  if (starts("RIFF") && starts("WEBP", 8)) return "image/webp";
  if (starts("\0\0\x01\0")) return "image/x-icon";

  // Past a prolog, comments and a doctype, the first element has to be <svg>.
  const text = bytes
    .subarray(0, 4096)
    .toString("utf8")
    .replace(/^\uFEFF/, "");
  const body = text.replace(
    /^(?:\s+|<\?[^>]*\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)+/i,
    "",
  );
  return /^<svg[\s>]/i.test(body) ? "image/svg+xml" : null;
}

export function toImageData(bytes: Buffer): string | null {
  const type = imageType(bytes);
  return type && `data:${type};base64,${bytes.toString("base64")}`;
}

/** The bytes of a base64 `data:` address, or null for any other one. */
export function bytesOfDataUrl(url: string): Buffer | null {
  const match = /^data:[^,]*;base64,([A-Za-z0-9+/=\s]+)$/i.exec(url);
  return match?.[1] ? Buffer.from(match[1], "base64") : null;
}
