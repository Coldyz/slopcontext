import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import {
  batchUpdate,
  findAllOccurrences,
  getDocument,
  type BatchUpdateRequest,
} from "../google/docs.js";
import { TextStyleSchema, buildTextStyle } from "../google/text-style.js";
import type { ToolContext } from "./basic-edits.js";

export function registerFormatText(
  server: McpServer,
  ctx: () => ToolContext,
) {
  server.tool(
    "format_matching_text",
    "Find text in a Google Doc and apply styling to it — no indices required. " +
      "Supported styles: bold, italic, underline, strikethrough, " +
      "foregroundColor/backgroundColor (hex like #ff0000), fontSize (points), " +
      'fontFamily (e.g. "Arial"), link (URL). Use `occurrence` to target a ' +
      'specific match: "first", "all" (default), or a 1-based index.',
    {
      documentId: z.string(),
      find: z.string().min(1),
      style: TextStyleSchema,
      matchCase: z.boolean().optional().default(true),
      occurrence: z
        .union([
          z.literal("first"),
          z.literal("all"),
          z.number().int().min(1),
        ])
        .optional()
        .default("all"),
    },
    async ({ documentId, find, style, matchCase, occurrence }) => {
      const { env, props } = ctx();
      const { textStyle, fields } = buildTextStyle(style);
      if (fields.length === 0) {
        return {
          content: [
            { type: "text" as const, text: "No style properties supplied." },
          ],
        };
      }

      const doc = await getDocument(env, props, documentId);
      const matches = findAllOccurrences(doc, find, matchCase);
      if (matches.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No occurrences of "${find}" found in the document.`,
            },
          ],
        };
      }

      let targets = matches;
      if (occurrence === "first") targets = matches.slice(0, 1);
      else if (typeof occurrence === "number") {
        targets = matches.slice(occurrence - 1, occurrence);
      }
      if (targets.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Requested occurrence ${String(occurrence)} of "${find}" not found (document has ${matches.length}).`,
            },
          ],
        };
      }

      // Back-to-front ordering matters even for same-range updateTextStyle
      // when later requests reference indices expected to stay stable.
      const sorted = [...targets].sort((a, b) => b.startIndex - a.startIndex);
      const requests: BatchUpdateRequest[] = sorted.map(
        ({ startIndex, endIndex }) => ({
          updateTextStyle: {
            range: { startIndex, endIndex },
            textStyle,
            fields: fields.join(","),
          },
        }),
      );
      await batchUpdate(env, props, documentId, requests);

      return {
        content: [
          {
            type: "text" as const,
            text: `Styled ${targets.length} occurrence(s) of "${find}".`,
          },
        ],
      };
    },
  );
}
