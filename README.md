# slopcontext

A remote MCP server that lets Claude **edit** Google Docs. Reads are handled
by Claude.ai's built-in Google Drive connector; this server only covers the
write path.

Runs on Cloudflare Workers. Two users can connect from separate Claude.ai
accounts and each authorize their own Google account — refresh tokens live
per-user inside the OAuth provider's encrypted grant store (KV).

## Tools exposed

| Tool | Purpose |
| --- | --- |
| `create_doc` | Create a new Google Doc, return its `documentId`. |
| `get_doc_structure` | Return `{ title, revisionId, endIndex, headings[] }` as a cheap outline — use before index-based edits. |
| `append_text` | Append to the end of the body. |
| `insert_text` | Insert at `"start"`, `"end"`, or an explicit index. |
| `replace_text` | `replaceAllText` — offset-free and idempotent. |
| `batch_edit` | Multiple insert / delete / format ops in one call. Reordered back-to-front internally so per-op indices stay valid against the pre-batch document. |

## Setup (~15 minutes)

Prerequisites: a Cloudflare account, a Google Cloud account, Node 20+, and
[`wrangler`](https://developers.cloudflare.com/workers/wrangler/install-and-update/)
(`npm install` below installs it locally).

### 1. Google Cloud Console

1. Open [console.cloud.google.com](https://console.cloud.google.com/) and
   create (or select) a project.
2. **APIs & Services → Library** → enable **Google Docs API** and
   **Google Drive API**.
3. **APIs & Services → OAuth consent screen** → External (unless you're in a
   Workspace org), fill in the minimum required fields. Add the scopes
   `.../auth/documents` and `.../auth/drive.file`. While the app is in
   Testing, add yourself and your second user as **Test users**.
4. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URIs: add both
     - `http://localhost:8787/callback` (for local dev)
     - `https://<your-worker>.<your-subdomain>.workers.dev/callback`
       (fill in after your first deploy; you can come back and add it)
5. Copy the **Client ID** and **Client secret**.

### 2. Cloudflare setup

```bash
npm install
npx wrangler login

# Create the KV namespace used by workers-oauth-provider.
npx wrangler kv namespace create OAUTH_KV
# Paste the returned `id` into wrangler.jsonc under kv_namespaces.
```

### 3. Secrets

For local dev, copy `.dev.vars.example` to `.dev.vars` and fill in the three
values:

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
COOKIE_ENCRYPTION_KEY=...   # openssl rand -hex 32
```

For production, push them as Worker secrets:

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put COOKIE_ENCRYPTION_KEY
```

### 4. Deploy

```bash
npx wrangler deploy
```

Note the URL in the output (e.g. `https://slopcontext.yourname.workers.dev`).
Add `https://<that-url>/callback` to the **Authorized redirect URIs** list
in Google Cloud Console if you hadn't already.

### 5. Connect from Claude.ai

1. In Claude.ai → **Settings → Connectors → Add custom connector**.
2. Name it something like "Google Docs editor".
3. Server URL: `https://<your-worker>.workers.dev/mcp`
4. Save — Claude.ai will auto-register as an OAuth client and kick off
   authorization. You'll be redirected to Google, approve the scopes, and
   land back in Claude.
5. Test by asking Claude to "create a Google Doc titled test" — it should
   call `create_doc` and hand you back the documentId.

### 6. Second user

Send your friend:
- The Worker URL (`https://<your-worker>.workers.dev/mcp`)
- An invitation to add themselves as a **Test user** in your Google Cloud
  OAuth consent screen (while in Testing mode), OR publish the app to
  remove that restriction.

They add the connector the same way and authorize their own Google account.
Each user's tokens are stored separately inside the OAuth provider's KV —
there's no single shared refresh token.

## Development

```bash
npm run dev          # wrangler dev on http://localhost:8787
npm test             # vitest run
npm run typecheck
```

The local OAuth loop works end-to-end if your Google client has
`http://localhost:8787/callback` in its redirect URIs.

## Architecture notes

- `src/index.ts` — wires `OAuthProvider` to the MCP transport and registers
  `tokenExchangeCallback` so Google access tokens get refreshed alongside
  MCP refresh-token grants.
- `src/google-handler.ts` — the `/authorize` and `/callback` endpoints
  that bridge Claude's MCP auth request to Google's OAuth.
- `src/google/oauth.ts` — Google token endpoints (authorize URL, code
  exchange, refresh, userinfo).
- `src/google/docs.ts` — a thin fetch-based wrapper around the Docs REST
  API. No `googleapis` npm package — it's Node-specific and oversized for
  this surface.
- `src/tools/basic-edits.ts` — the five index-shift-safe tools.
- `src/tools/batch-edit.ts` — the index-shift-aware tool; pure helpers are
  separated for unit testing.

## Things intentionally omitted

- No rate limiting — Google's per-project quota is more than enough for two
  users.
- No persistent audit log beyond Cloudflare's default request logs.
- No analytics.
- No approval-dialog UI between the MCP auth request and the Google
  redirect — not needed for a personal multi-user tool.
