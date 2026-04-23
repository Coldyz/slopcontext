import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import {
  batchUpdate,
  createDocument,
  getDocument,
  summarizeStructure,
  type BatchUpdateRequest,
} from "../google/docs.js";
import type { Props } from "../types.js";

export type ToolContext = { env: Env; props: Props };

const text = (value: string) => ({
  content: [{ type: "text" as const, text: value }],
});
const json = (value: unknown) => text(JSON.stringify(value, null, 2));

export function registerBasicEdits(
  server: McpServer,
  ctx: () => ToolContext,
) {
  server.tool(
    "create_doc",
    "Create a new Google Doc with the given title and return its documentId.",
    { title: z.string().min(1).describe("Title for the new document.") },
    async ({ title }) => {
      const { env, props } = ctx();
      const doc = await createDocument(env, props, title);
      return json(doc);
    },
  );

  server.tool(
    "get_doc_structure",
    "Return a lightweight outline of a Google Doc: title, revisionId, total " +
      "endIndex, and the list of headings with their char ranges. Use this " +
      "before index-based edits so you can target locations without reading " +
      "the whole document.",
    {
      documentId: z.string().describe("The Google Doc documentId."),
    },
    async ({ documentId }) => {
      const { env, props } = ctx();
      const doc = await getDocument(env, props, documentId);
      return json(summarizeStructure(doc));
    },
  );

  server.tool(
    "append_text",
    "Append text to the end of a Google Doc's body. A trailing newline is " +
      "added only if the supplied text does not already end with one.",
    {
      documentId: z.string(),
      text: z.string().min(1).describe("Text to append. Include newlines for structure."),
    },
    async ({ documentId, text: payload }) => {
      const { env, props } = ctx();
      const toInsert = payload.endsWith("\n") ? payload : `${payload}\n`;
      const requests: BatchUpdateRequest[] = [
        {
          insertText: {
            endOfSegmentLocation: { segmentId: "" },
            text: toInsert,
          },
        },
      ];
      await batchUpdate(env, props, documentId, requests);
      return text(`Appended ${toInsert.length} characters to ${documentId}.`);
    },
  );

  server.tool(
    "insert_text",
    "Insert text at a specific location in a Google Doc. Location may be " +
      '"start" (index 1), "end" (end of body), or a 1-based numeric index ' +
      "from get_doc_structure.",
    {
      documentId: z.string(),
      location: z.union([
        z.literal("start"),
        z.literal("end"),
        z.object({ index: z.number().int().min(1) }),
      ]),
      text: z.string().min(1),
    },
    async ({ documentId, location, text: payload }) => {
      const { env, props } = ctx();
      let insertText: BatchUpdateRequest;
      if (location === "end") {
        insertText = {
          insertText: {
            endOfSegmentLocation: { segmentId: "" },
            text: payload,
          },
        };
      } else {
        const index = location === "start" ? 1 : location.index;
        insertText = {
          insertText: { location: { index }, text: payload },
        };
      }
      await batchUpdate(env, props, documentId, [insertText]);
      return text(`Inserted ${payload.length} characters.`);
    },
  );

  server.tool(
    "replace_text",
    "Replace all occurrences of a string in a Google Doc. Offset-free and " +
      "idempotent — re-running with the same args does not corrupt the doc.",
    {
      documentId: z.string(),
      find: z.string().min(1),
      replace: z.string(),
      matchCase: z.boolean().optional().default(false),
    },
    async ({ documentId, find, replace, matchCase }) => {
      const { env, props } = ctx();
      const requests: BatchUpdateRequest[] = [
        {
          replaceAllText: {
            containsText: { text: find, matchCase },
            replaceText: replace,
          },
        },
      ];
      await batchUpdate(env, props, documentId, requests);
      return text(`Replaced all occurrences of "${find}".`);
    },
  );
}
