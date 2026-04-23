# Google Docs Editing MCP Server

## What we're building

A lightweight remote MCP server that lets Claude (via the Claude.ai custom connector system) **edit** Google Docs. Reads are already handled by the official Google Drive connector — this server only needs to cover the write path.

The end use case: a shared notes doc between me and a friend, both using Claude, where either Claude instance can append, amend, and restructure the doc so context stays in sync.

## Scope boundaries

**In scope:**
- Editing operations on existing Google Docs (insert, append, replace, format, delete ranges)
- Creating new Google Docs when asked
- OAuth 2.0 with Google, including token refresh and persistence
- Remote hosting so both users can connect from their own Claude accounts
- Clear README so a second user (my friend) can point their Claude.ai at the same server and auth their own Google account

**Out of scope:**
- Reading docs — the official Drive connector already does this well
- Drive file management (moving, sharing, permissions) — not needed for the core use case
- Sheets, Slides, or other Workspace apps
- A UI beyond what OAuth requires

## Design freedom

You have wide latitude on:
- Language/runtime (TypeScript on Node or Workers, Python, Go — pick what's cleanest for MCP + Google APIs)
- Hosting target (Cloudflare Workers, Fly.io, Railway, a small VPS — optimize for "cheap + easy to redeploy")
- Storage for OAuth tokens (SQLite, KV, Postgres — whatever fits the host)
- Tool granularity — decide whether to expose many fine-grained tools (`insert_text`, `replace_text`, `format_text`) or fewer coarse ones (`edit_doc` that takes a batchUpdate-style payload). Lean toward whatever gives Claude the clearest affordances without being verbose.
- Error handling and retry strategy
- Whether to cache doc structure between calls

Make the calls you think are right. Explain tradeoffs in the PR description / commit messages when a decision isn't obvious.

## Non-negotiables

1. **Multi-user from day one.** The server must support at least two distinct Google accounts authenticating independently. Don't hardcode a single refresh token.
2. **Idempotent where possible.** `replace_text` with the same args shouldn't corrupt the doc on retry.
3. **Handle batchUpdate index shifting.** Google Docs character offsets change as edits apply. Either process edits back-to-front or use `replaceAllText` which is offset-free.
4. **Scope minimization.** OAuth scopes should be the narrowest that still work. Start with `https://www.googleapis.com/auth/documents` and add `drive.file` only if doc creation/lookup needs it.
5. **Secrets never in the repo.** Client ID/secret go in env vars or the host's secret store.

## Suggested tool surface (you can adjust)

- `create_doc(title)` → returns documentId
- `append_text(documentId, text, style?)` — most common operation for a notes doc
- `insert_text(documentId, location, text)` — location can be "start", "end", or an index
- `replace_text(documentId, find, replace, matchCase?)`
- `delete_range(documentId, startIndex, endIndex)`
- `format_range(documentId, startIndex, endIndex, style)` — bold, italic, heading level, etc.
- `get_doc_structure(documentId)` — returns a lightweight outline (headings + char ranges) so Claude can target edits without reading the whole doc

That last one is the important ergonomic piece: it lets Claude plan edits without needing to re-read the full doc through the Drive connector every turn.

## Testing

- Unit tests on the request-building logic (batchUpdate payload shape)
- One end-to-end test against a throwaway Google Doc in a test account
- Don't over-invest in test infrastructure — this is a personal tool

## Deployment + onboarding

README should cover:
1. Google Cloud Console setup (enable Docs API, create OAuth client, authorized redirect URIs)
2. Environment variables
3. Deploy command for the chosen host
4. How to add the server URL in Claude.ai → Settings → Connectors
5. OAuth flow walkthrough (first-time user)

A second person should be able to follow the README and be editing docs through their Claude within 15 minutes.

## Things I don't care about

- Perfect test coverage
- Supporting runtimes other than the one you pick
- Rate limiting (Google's own limits are fine for two users)
- Analytics / logging beyond basic error logs
