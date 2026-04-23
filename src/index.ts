import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { googleHandler } from "./google-handler.js";
import { googleTokenExchangeCallback } from "./google/oauth.js";
import { registerTools } from "./tools/index.js";
import type { Props } from "./types.js";

export class GoogleDocsMCP extends McpAgent<Env, Record<string, never>, Props> {
  server = new McpServer({
    name: "slopcontext-google-docs",
    version: "0.1.0",
  });

  async init() {
    registerTools(this.server, () => ({ env: this.env, props: this.props }));
  }
}

export default new OAuthProvider({
  apiHandlers: {
    "/mcp": GoogleDocsMCP.serve("/mcp"),
    "/sse": GoogleDocsMCP.serveSSE("/sse"),
  },
  defaultHandler: googleHandler,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
  tokenExchangeCallback: googleTokenExchangeCallback,
});
