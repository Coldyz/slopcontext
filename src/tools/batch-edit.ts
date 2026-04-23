import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { batchUpdate, type BatchUpdateRequest } from "../google/docs.js";
import { TextStyleSchema, buildTextStyle } from "../google/text-style.js";
import type { ToolContext } from "./basic-edits.js";

const InsertOp = z.object({
  type: z.literal("insert"),
  index: z.number().int().min(1),
  text: z.string().min(1),
});
const DeleteOp = z.object({
  type: z.literal("delete"),
  startIndex: z.number().int().min(1),
  endIndex: z.number().int().min(2),
});
const FormatOp = z.object({
  type: z.literal("format"),
  startIndex: z.number().int().min(1),
  endIndex: z.number().int().min(2),
  style: TextStyleSchema.extend({
    headingLevel: z.number().int().min(0).max(6).optional(),
  }),
});

export const BatchOp = z.discriminatedUnion("type", [
  InsertOp,
  DeleteOp,
  FormatOp,
]);
export type BatchOp = z.infer<typeof BatchOp>;

// Leftmost index affected by the operation — the sort key for back-to-front
// ordering. Processing higher indices first means later ops don't see their
// coordinates shifted by earlier inserts/deletes applied to the same doc.
export function leftmostIndex(op: BatchOp): number {
  return op.type === "insert" ? op.index : op.startIndex;
}

export function sortOperationsBackToFront(ops: BatchOp[]): BatchOp[] {
  return [...ops].sort((a, b) => leftmostIndex(b) - leftmostIndex(a));
}

function headingNamedStyle(level: number): string {
  return level === 0 ? "NORMAL_TEXT" : `HEADING_${level}`;
}

export function buildRequestsForOperation(op: BatchOp): BatchUpdateRequest[] {
  switch (op.type) {
    case "insert":
      return [{ insertText: { location: { index: op.index }, text: op.text } }];

    case "delete":
      return [
        {
          deleteContentRange: {
            range: { startIndex: op.startIndex, endIndex: op.endIndex },
          },
        },
      ];

    case "format": {
      const requests: BatchUpdateRequest[] = [];
      const { headingLevel, ...textStyleInput } = op.style;
      const { textStyle, fields } = buildTextStyle(textStyleInput);
      if (fields.length > 0) {
        requests.push({
          updateTextStyle: {
            range: { startIndex: op.startIndex, endIndex: op.endIndex },
            textStyle,
            fields: fields.join(","),
          },
        });
      }
      if (headingLevel !== undefined) {
        requests.push({
          updateParagraphStyle: {
            range: { startIndex: op.startIndex, endIndex: op.endIndex },
            paragraphStyle: {
              namedStyleType: headingNamedStyle(headingLevel),
            },
            fields: "namedStyleType",
          },
        });
      }
      return requests;
    }
  }
}

export function buildBatchUpdateRequests(ops: BatchOp[]): BatchUpdateRequest[] {
  return sortOperationsBackToFront(ops).flatMap(buildRequestsForOperation);
}

export function registerBatchEdit(
  server: McpServer,
  ctx: () => ToolContext,
) {
  server.tool(
    "batch_edit",
    "Apply multiple index-based edits (insert, delete, format) to a Google " +
      "Doc in one call. Operations are reordered back-to-front internally so " +
      "each op's indices stay valid relative to the original document. " +
      "Specify indices against the doc state *before* any op in this batch.",
    {
      documentId: z.string(),
      operations: z.array(BatchOp).min(1),
    },
    async ({ documentId, operations }) => {
      const { env, props } = ctx();
      const requests = buildBatchUpdateRequests(operations);
      await batchUpdate(env, props, documentId, requests);
      return {
        content: [
          {
            type: "text" as const,
            text: `Applied ${operations.length} operation(s) as ${requests.length} Docs request(s).`,
          },
        ],
      };
    },
  );
}
