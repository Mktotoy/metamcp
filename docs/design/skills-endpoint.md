# Design question: opt-in skills endpoint (MCP Skills extension)

Status: draft, waiting for Alex's yes. No code in this branch yet.

## What

A new route family, `/metamcp/:endpoint_name/skills`, that serves Agent Skills to clients through the MCP Skills extension (`io.modelcontextprotocol/skills`, SEP-2640, Final). Properties:

- Off by default, enabled per endpoint. Endpoints without the flag get no new route behaviour.
- Speaks MCP revision 2026-07-28 statelessly: `server/discover`, then requests carrying per-request `_meta`. No `initialize`, no session.
- Methods: `server/discover`, `skills/list`, `skills/get`, `resources/list`, `resources/read`, `resources/templates/list`, `tools/list` (empty), `ping`. GET and DELETE answer 405.
- Auth: the same `lookupEndpoint`, `authenticateApiKey` and rate-limit middlewares as `/:endpoint_name/mcp`. No anonymous access.
- Skill content in v1: a folder per endpoint (`SKILL.md` plus supporting files, manifest with SHA-256 digests). Relaying upstream servers' skills is deferred to v2.

## Why

Claude Code loads MCP skills only when the server speaks the 2026-07-28 revision. On the gateway's current legacy path (SDK 1.32, `initialize` only, `answerDiscoverAsLegacy`), skills never load. Verified locally: legacy negotiation gives no `skills/list`; modern negotiation with a correct `server/discover` gives three skills and resolves `/<server>:llm-council` in the autocomplete.

Changing `server/discover` on the existing `/:endpoint_name/mcp` path would reach every connector at once (see the comment on `answerDiscoverAsLegacy`). A separate route family keeps every existing connector's answer unchanged.

## What it overlaps

- Session-less request handling in `streamable-http.ts` (`prereadSessionlessPost`, `answerDiscoverAsLegacy`). The new route does not reuse them: it answers `server/discover` modern and needs no session. Overlap is in the auth and endpoint lookup, which the new route reuses.
- The MCP transport itself. A second, stateless JSON-RPC implementation for one route family. This is the main overlap to decide on.
- Non-goals: none touched. Nothing on `main`, no rebase onto `ai-dev`, no public security issue.

## Alternatives I see

1. Hand-rolled stateless JSON-RPC handler, about 200 lines, no new dependency. Tested locally against Claude Code 2.1.355 in a clean environment.
2. `@modelcontextprotocol/server` 2.x next to SDK 1.32. Needs Node 20 or newer (the image uses Node 24), and pulls `@modelcontextprotocol/core`, `zod` v4 and `@opentelemetry/api`. Adds a dependency tree and a lockfile update to a repo that has a supply-chain guard.
3. Skills server outside the gateway (one small modern server per skill repo, added as a connector). No change to MKT Relay, one more connector to run.

I lean to 1 for v1, with 2 reconsidered if the protocol surface grows.

## Questions for Alex

1. Is a new route family `/metamcp/:endpoint_name/skills` acceptable, or should it sit under the existing `/mcp` path with a version check?
2. Hand-rolled handler (1) or the official 2.x SDK next to 1.32 (2)?
3. Per-endpoint opt-in: an env allowlist for v1, or a database column with a migration?
4. Skill content source for v1: a folder on the host, or a database table?

Answer here or in team__ask. The implementation starts after the answer.
