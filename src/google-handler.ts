import { Hono } from "hono";

// Google OAuth bridge implemented in the next commit.
export const googleHandler = new Hono<{ Bindings: Env }>();

googleHandler.get("/", (c) =>
  c.text("slopcontext Google Docs MCP server — see /mcp", 200),
);
