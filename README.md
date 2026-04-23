# slopcontext

Remote MCP server that lets Claude **edit** Google Docs — a shared-notes tool
for two or more Claudes to append, amend, and restructure the same document
without losing context. Reads are handled by Claude.ai's built-in Google Drive
connector.

Runs on Cloudflare Workers (or locally under `wrangler dev`). Each user
authorizes their own Google account; tokens are kept in per-user encrypted
grants, no shared credentials.

## Tools

| Tool | What it does |
| --- | --- |
| `create_doc` | Create a new Google Doc, return `documentId`. |
| `get_doc_structure` | Outline: title, revisionId, total endIndex, headings + ranges. |
| `append_text` | Append to the end of the body. |
| `insert_text` | Insert at `"start"`, `"end"`, or an explicit index. |
| `replace_text` | `replaceAllText` — offset-free, idempotent. |
| `format_matching_text` | Find text and style it (bold, italic, underline, strikethrough, hex colors, font size/family, link). No indices needed. |
| `batch_edit` | Multiple insert/delete/format ops in one call, reordered back-to-front internally so indices stay valid. |

## Setup

Requires Node 20+.

### 1. Google Cloud

1. [console.cloud.google.com](https://console.cloud.google.com) → create or
   pick a project.
2. APIs → enable **Google Docs API** and **Google Drive API**.
3. OAuth consent screen → **External**, add yourself (and anyone else who
   will connect) under **Test users**.
4. Credentials → **Create OAuth client ID** → **Web application**.
   Authorized redirect URIs:
   - `http://localhost:8787/callback` for local dev
   - `https://<your-worker>.<subdomain>.workers.dev/callback` after first
     deploy (you can add it later)
5. Save the Client ID and Client Secret somewhere.

### 2. Local dev (fastest way to try it with Claude Desktop)

```bash
npm install
cp .dev.vars.example .dev.vars
echo "COOKIE_ENCRYPTION_KEY=$(openssl rand -hex 32)" >> .dev.vars
# Then open .dev.vars and paste your Google Client ID and Secret.
npm run dev
```

That runs the server at `http://localhost:8787`. Point Claude Desktop at it
by editing `~/Library/Application Support/Claude/claude_desktop_config.json`
(macOS — equivalent path on other OSes) and adding:

```jsonc
{
  "mcpServers": {
    "slopcontext": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://localhost:8787/mcp"]
    }
  }
}
```

If `npx` on your PATH isn't Node 20+, use an absolute path to v20's `node`
plus `npx-cli.js` (see the troubleshooting note in `src/index.ts` commit
history). Cmd-Q Claude Desktop fully, reopen, and a browser tab should pop
for Google OAuth on first use.

Note: Claude.ai (web) cannot reach `localhost` — use Claude Desktop for
local dev, or deploy (next section).

### 3. Deploy to Cloudflare (for Claude.ai or sharing with a friend)

```bash
npx wrangler login
npx wrangler kv namespace create OAUTH_KV
# Paste the returned id into wrangler.jsonc under kv_namespaces.

npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put COOKIE_ENCRYPTION_KEY    # openssl rand -hex 32

npx wrangler deploy
```

Take the deploy URL, add `/callback` to your Google OAuth client's
redirect URIs, and in Claude.ai → Settings → Connectors → Add custom
connector → paste `https://<worker>.workers.dev/mcp`. Authorize Google
on first use.

### 4. Letting a friend connect

Friends do **not** need to clone this repo, set up Google Cloud, or deploy
anything — they just connect their Claude to your deployed URL.

Two things you need to do on their behalf:

1. **Add their Gmail as a Test user** on your OAuth consent screen. Without
   this they hit `Error 403: access_denied` on first sign-in.
2. **Send them [FRIEND-SETUP.md](./FRIEND-SETUP.md)** with your connector
   URL — that doc walks them through adding the connector in Claude.ai or
   Claude Desktop.

Each friend's Google refresh token lives in your KV under their own Google
sub ID, fully isolated from yours.

Docs aren't shared between accounts by slopcontext — use **Drive's native
Share UI** on any doc either of you wants the other to edit.

## Development

```bash
npm run dev         # wrangler dev on http://localhost:8787
npm test            # vitest run
npm run typecheck
```

## Notes

- Google Docs API reads are **not** exposed — use the Drive connector
  alongside this server for reads.
- Tables aren't searched by `format_matching_text` (text inside tables is
  not found).
- No rate limiting, no analytics, no shared secrets — it's a personal
  tool for a handful of users.
