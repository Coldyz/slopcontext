import type { Props } from "../types.js";
import { refreshGoogleAccessToken } from "./oauth.js";

const DOCS_API = "https://docs.googleapis.com/v1/documents";

// Subset of the fields from documents.get that we actually consume.
export type GoogleDoc = {
  documentId: string;
  title: string;
  revisionId: string;
  body: {
    content: StructuralElement[];
  };
};

export type StructuralElement = {
  startIndex?: number;
  endIndex?: number;
  paragraph?: {
    elements?: {
      startIndex?: number;
      endIndex?: number;
      textRun?: { content: string };
    }[];
    paragraphStyle?: {
      namedStyleType?: string;
    };
  };
};

type CallInit = Omit<RequestInit, "headers"> & { headers?: Record<string, string> };

// Runs a Google API call with the user's access token. On 401 we refresh once
// using the refresh token and retry — covers the narrow window where the
// access token expires mid-MCP-session before the next token-exchange hook.
async function callGoogle(
  env: Env,
  props: Props,
  path: string,
  init: CallInit = {},
): Promise<Response> {
  const doFetch = (token: string) =>
    fetch(`${DOCS_API}${path}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });

  let res = await doFetch(props.googleAccessToken);
  if (res.status !== 401) return res;

  const refreshed = await refreshGoogleAccessToken({
    refreshToken: props.googleRefreshToken,
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  });
  return doFetch(refreshed.access_token);
}

async function parseOrThrow<T>(res: Response, op: string): Promise<T> {
  if (!res.ok) {
    throw new Error(`Google Docs ${op} failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as T;
}

export async function createDocument(
  env: Env,
  props: Props,
  title: string,
): Promise<{ documentId: string; title: string }> {
  const res = await callGoogle(env, props, "", {
    method: "POST",
    body: JSON.stringify({ title }),
  });
  const doc = await parseOrThrow<GoogleDoc>(res, "documents.create");
  return { documentId: doc.documentId, title: doc.title };
}

export async function getDocument(
  env: Env,
  props: Props,
  documentId: string,
): Promise<GoogleDoc> {
  const res = await callGoogle(env, props, `/${encodeURIComponent(documentId)}`);
  return parseOrThrow<GoogleDoc>(res, "documents.get");
}

export type BatchUpdateRequest = Record<string, unknown>;

export async function batchUpdate(
  env: Env,
  props: Props,
  documentId: string,
  requests: BatchUpdateRequest[],
): Promise<unknown> {
  const res = await callGoogle(
    env,
    props,
    `/${encodeURIComponent(documentId)}:batchUpdate`,
    {
      method: "POST",
      body: JSON.stringify({ requests }),
    },
  );
  return parseOrThrow<unknown>(res, "documents.batchUpdate");
}

// Produce a compact outline: title + document length + heading tree.
export function summarizeStructure(doc: GoogleDoc): {
  documentId: string;
  title: string;
  revisionId: string;
  endIndex: number;
  headings: { level: number; text: string; startIndex: number; endIndex: number }[];
} {
  const headings: {
    level: number;
    text: string;
    startIndex: number;
    endIndex: number;
  }[] = [];
  let maxEnd = 0;

  for (const element of doc.body.content) {
    if (element.endIndex && element.endIndex > maxEnd) maxEnd = element.endIndex;

    const para = element.paragraph;
    if (!para) continue;
    const named = para.paragraphStyle?.namedStyleType;
    if (!named || !named.startsWith("HEADING_")) continue;

    const levelDigit = named.slice("HEADING_".length);
    const level = Number(levelDigit);
    if (!Number.isInteger(level) || level < 1 || level > 6) continue;

    const text = (para.elements ?? [])
      .map((el) => el.textRun?.content ?? "")
      .join("")
      .replace(/\n$/, "")
      .trim();
    if (!text) continue;

    headings.push({
      level,
      text,
      startIndex: element.startIndex ?? 0,
      endIndex: element.endIndex ?? 0,
    });
  }

  return {
    documentId: doc.documentId,
    title: doc.title,
    revisionId: doc.revisionId,
    endIndex: maxEnd,
    headings,
  };
}
