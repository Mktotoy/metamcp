/**
 * What a caller is told when the database refuses a write or cannot be
 * reached. Every sentence is written here and chosen from the SQLSTATE, the
 * constraint name or the errno alone: the error's own message, detail and
 * parameters can quote the row, and are never read.
 */
export const CONSTRAINTS: Readonly<Record<string, string>> = {
  namespaces_name_regex_check:
    "A namespace name can only have unaccented letters, digits, - and _.",
  namespaces_name_user_unique_idx: "A namespace with this name already exists.",
  mcp_servers_name_user_unique_idx: "A server with this name already exists.",
  endpoints_name_unique: "An endpoint with this name already exists.",
  api_keys_name_per_user_idx: "You already have an API key with this name.",
};

const UNREACHABLE =
  "The gateway's database cannot be reached right now. Try again in a moment.";
const CONCURRENT =
  "Another change was being saved at the same time. Try again.";
const OUT_OF_RANGE = "One of the values is not accepted by the database.";

const CODES: Readonly<Record<string, string>> = {
  "23505": "An item with the same name or identifier already exists.",
  "23503":
    "This refers to an item that no longer exists, or is still used by another one. Reload the page and try again.",
  "23502": "A required value is missing.",
  "23514": OUT_OF_RANGE,
  "22001": "One of the values is too long.",
  "22003": OUT_OF_RANGE,
  "22P02": OUT_OF_RANGE,
  "40001": CONCURRENT,
  "40P01": CONCURRENT,
  "55P03": CONCURRENT,
  "57014": "The database took too long to answer. Try again in a moment.",
  "53300": UNREACHABLE,
  "57P01": UNREACHABLE,
  "57P03": UNREACHABLE,
  "08001": UNREACHABLE,
  "08006": UNREACHABLE,
};

/** Set by the network stack, so they mean the database only on a query error. */
const NETWORK = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
]);

const lookup = (
  table: Readonly<Record<string, string>>,
  key: unknown,
): string | undefined =>
  typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key)
    ? table[key]
    : undefined;

/** As many links of a `cause` chain as `describeDbError` reads. */
const MAX_CAUSE_DEPTH = 4;

/** The sentence for a known database failure, or `undefined`. */
export function dbErrorMessage(error: unknown): string | undefined {
  try {
    let current: unknown = error;
    let query = false;
    for (let depth = 0; depth < MAX_CAUSE_DEPTH && current; depth += 1) {
      if (typeof current !== "object") return undefined;
      const link = current as Record<string, unknown>;
      query ||= "query" in link && "params" in link;
      const known =
        lookup(CONSTRAINTS, link.constraint) ?? lookup(CODES, link.code);
      if (known) return known;
      if (query && typeof link.code === "string" && NETWORK.has(link.code)) {
        return UNREACHABLE;
      }
      current = link.cause;
    }
  } catch {
    // A thrown value can have getters or be a proxy: it is not a known one.
  }
  return undefined;
}
