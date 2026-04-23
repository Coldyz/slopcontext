# Connecting to a slopcontext server as a guest

You're here because someone (your "host") is running a slopcontext server
and wants your Claude to connect to it — so both your Claudes can edit the
same Google Docs.

## What you need

- Your own Google account (Gmail).
- Either Claude.ai (web) OR Claude Desktop installed.
- From your host: the **connector URL** they give you — ends in `/mcp`,
  looks like `https://something.workers.dev/mcp`.

## What you do NOT need

- No need to clone this repo.
- No need to create a Google Cloud project, OAuth client, or any API keys.
- No need to deploy anything.

Your host handles all the server-side pieces.

## Step 1 — Ask your host to add you as a Test user

While the app is in Google's "Testing" mode (the default until the host
goes through Google's verification review), your Gmail has to be explicitly
listed as a Test user by the host, or Google will block your authorization
with `Error 403: access_denied`.

Message them something like:

> Can you add `yourname@gmail.com` as a Test user on your Google Cloud
> OAuth consent screen for slopcontext?

You're done with this step once they confirm.

## Step 2 — Add the connector to your Claude

Pick one of the two depending on which Claude you use:

### Option A — Claude.ai (web) — easiest

1. Go to Claude.ai → **Settings** → **Connectors**.
2. Click **Add custom connector**.
3. Paste the URL your host gave you.
4. Save. Claude.ai will prompt for Google authorization the first time
   you ask Claude to use one of the slopcontext tools.

### Option B — Claude Desktop

Claude Desktop's config file needs to know how to reach the server via a
small stdio shim called `mcp-remote` (auto-downloaded by `npx`).

1. Make sure Node 18+ is installed on your machine (`node --version`
   should print 18 or higher). If not, install from
   [nodejs.org](https://nodejs.org).

2. Open Claude Desktop's config file:
   - **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
   - **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`
   - **Linux**: `~/.config/Claude/claude_desktop_config.json`

   If the file doesn't exist, create it.

3. Add a `slopcontext` entry under `mcpServers` — replace the URL with the
   one your host gave you:

   ```json
   {
     "mcpServers": {
       "slopcontext": {
         "command": "npx",
         "args": ["-y", "mcp-remote", "https://YOUR-HOSTS-URL.workers.dev/mcp"]
       }
     }
   }
   ```

   If you already have other entries under `mcpServers`, add `slopcontext`
   as another key alongside them.

4. Fully quit Claude Desktop (Cmd-Q on macOS; make sure it isn't just
   minimized to the tray) and reopen.

5. On your next conversation, when you ask Claude to do something with
   Google Docs, a browser tab will pop open asking you to sign in to
   Google. Approve — you'll be back in Claude within a few seconds.

## Step 3 — Using it

Ask Claude things like:

> Create a Google Doc titled "brainstorm" and append the text "opening
> thoughts."

Or, once a doc exists and you have its URL:

> In the doc at https://docs.google.com/document/d/DOC_ID/edit, underline
> every occurrence of the word "deadline" and color it red.

### Sharing docs with your host (or the other way around)

slopcontext does **not** share docs between Google accounts — that's still
Google Drive's job. When you create a doc via Claude, it lands in **your**
Drive. For your host's Claude to edit it, open the doc on docs.google.com,
click **Share**, and add your host's Gmail with **Editor** permissions.
Vice versa when they create a doc and want you editing it.

Once shared, just give the `documentId` (or the doc URL) to Claude — the
slopcontext tools will work as long as your Google account has edit
permission on the doc.

## Troubleshooting

**`Error 403: access_denied` during Google sign-in**
Your host hasn't added your Gmail to Test users yet. Ping them.

**"Invalid grant" or repeated re-auth prompts after about a week**
Google expires refresh tokens for Testing-mode OAuth apps after 7 days. Go
back through the connector flow — for Claude.ai, use the Reconnect button
in Settings → Connectors; for Claude Desktop, delete the cached token at
`~/.mcp-auth/mcp-remote-<version>/` and restart the app.

**Claude Desktop says "Server disconnected" immediately**
Check the MCP log at `~/Library/Logs/Claude/mcp-server-slopcontext.log`
(on macOS) and send the last 30 lines to your host — usually a Node
version or path issue.

**"I can't read the doc" / "permission denied"**
The doc's owner (you or your host) hasn't shared it with the other
person's Google account yet. Open it on docs.google.com → Share → add the
other person as Editor.
