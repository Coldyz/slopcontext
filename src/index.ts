import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { googleHandler } from "./google-handler.js";
import { makeGoogleTokenExchangeCallback } from "./google/oauth.js";
import { registerTools } from "./tools/index.js";
import type { Props } from "./types.js";

export class GoogleDocsMCP extends McpAgent<Env, Record<string, never>, Props> {
  server = new McpServer({
    name: "slopcontext-google-docs",
    version: "0.1.0",
  });

  async init() {
    // Tools only run after the OAuth provider has authenticated the request,
    // so props is guaranteed to be populated by the time a tool handler
    // invokes this getter.
    registerTools(this.server, () => ({
      env: this.env,
      props: this.props!,
    }));
  }
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const provider = new OAuthProvider({
      apiHandlers: {
        "/mcp": GoogleDocsMCP.serve("/mcp"),
        "/sse": GoogleDocsMCP.serveSSE("/sse"),
      },
      defaultHandler: googleHandler,
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/token",
      clientRegistrationEndpoint: "/register",
      tokenExchangeCallback: makeGoogleTokenExchangeCallback(env),
    });
    return provider.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
