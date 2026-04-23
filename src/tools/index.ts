import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { registerBasicEdits, type ToolContext } from "./basic-edits.js";
import { registerBatchEdit } from "./batch-edit.js";
import { registerFormatText } from "./format-text.js";

export type { ToolContext } from "./basic-edits.js";

export function registerTools(
  server: McpServer,
  ctx: () => ToolContext,
) {
  registerBasicEdits(server, ctx);
  registerBatchEdit(server, ctx);
  registerFormatText(server, ctx);
}
