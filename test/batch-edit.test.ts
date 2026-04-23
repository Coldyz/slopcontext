import { describe, expect, it } from "vitest";

import {
  buildBatchUpdateRequests,
  buildRequestsForOperation,
  leftmostIndex,
  sortOperationsBackToFront,
  type BatchOp,
} from "../src/tools/batch-edit.js";

describe("leftmostIndex", () => {
  it("uses .index for insert ops", () => {
    expect(leftmostIndex({ type: "insert", index: 42, text: "x" })).toBe(42);
  });
  it("uses .startIndex for delete and format ops", () => {
    expect(leftmostIndex({ type: "delete", startIndex: 10, endIndex: 20 })).toBe(
      10,
    );
    expect(
      leftmostIndex({
        type: "format",
        startIndex: 7,
        endIndex: 12,
        style: { bold: true },
      }),
    ).toBe(7);
  });
});

describe("sortOperationsBackToFront", () => {
  it("orders operations by descending leftmost index", () => {
    const ops: BatchOp[] = [
      { type: "insert", index: 5, text: "a" },
      { type: "delete", startIndex: 50, endIndex: 60 },
      { type: "format", startIndex: 20, endIndex: 30, style: { bold: true } },
      { type: "insert", index: 100, text: "z" },
    ];
    const sorted = sortOperationsBackToFront(ops);
    expect(sorted.map(leftmostIndex)).toEqual([100, 50, 20, 5]);
  });

  it("does not mutate the input array", () => {
    const ops: BatchOp[] = [
      { type: "insert", index: 1, text: "a" },
      { type: "insert", index: 100, text: "b" },
    ];
    const snapshot = [...ops];
    sortOperationsBackToFront(ops);
    expect(ops).toEqual(snapshot);
  });

  it("is stable enough for the back-to-front safety claim", () => {
    // Classic index-shift hazard: two deletes whose absolute indices describe
    // regions of the ORIGINAL doc. Processing the lower one first shifts the
    // higher one's indices; processing the higher one first does not.
    const ops: BatchOp[] = [
      { type: "delete", startIndex: 5, endIndex: 10 },
      { type: "delete", startIndex: 20, endIndex: 25 },
    ];
    const sorted = sortOperationsBackToFront(ops);
    expect(sorted[0]).toMatchObject({ startIndex: 20 });
    expect(sorted[1]).toMatchObject({ startIndex: 5 });
  });
});

describe("buildRequestsForOperation", () => {
  it("builds a single insertText request for insert", () => {
    expect(
      buildRequestsForOperation({ type: "insert", index: 7, text: "hi" }),
    ).toEqual([{ insertText: { location: { index: 7 }, text: "hi" } }]);
  });

  it("builds a single deleteContentRange request for delete", () => {
    expect(
      buildRequestsForOperation({
        type: "delete",
        startIndex: 4,
        endIndex: 9,
      }),
    ).toEqual([
      { deleteContentRange: { range: { startIndex: 4, endIndex: 9 } } },
    ]);
  });

  it("emits updateTextStyle with a fields mask for inline styling", () => {
    const reqs = buildRequestsForOperation({
      type: "format",
      startIndex: 1,
      endIndex: 5,
      style: { bold: true, italic: false },
    });
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toEqual({
      updateTextStyle: {
        range: { startIndex: 1, endIndex: 5 },
        textStyle: { bold: true, italic: false },
        fields: "bold,italic",
      },
    });
  });

  it("emits updateParagraphStyle for headingLevel", () => {
    const reqs = buildRequestsForOperation({
      type: "format",
      startIndex: 1,
      endIndex: 10,
      style: { headingLevel: 2 },
    });
    expect(reqs).toEqual([
      {
        updateParagraphStyle: {
          range: { startIndex: 1, endIndex: 10 },
          paragraphStyle: { namedStyleType: "HEADING_2" },
          fields: "namedStyleType",
        },
      },
    ]);
  });

  it("emits headingLevel 0 as NORMAL_TEXT", () => {
    const reqs = buildRequestsForOperation({
      type: "format",
      startIndex: 1,
      endIndex: 10,
      style: { headingLevel: 0 },
    });
    expect(reqs[0]).toMatchObject({
      updateParagraphStyle: {
        paragraphStyle: { namedStyleType: "NORMAL_TEXT" },
      },
    });
  });

  it("emits two requests when both inline styling and heading level are set", () => {
    const reqs = buildRequestsForOperation({
      type: "format",
      startIndex: 1,
      endIndex: 10,
      style: { bold: true, headingLevel: 1 },
    });
    expect(reqs).toHaveLength(2);
    expect(reqs[0]).toMatchObject({ updateTextStyle: {} });
    expect(reqs[1]).toMatchObject({ updateParagraphStyle: {} });
  });
});

describe("buildBatchUpdateRequests", () => {
  it("sorts ops back-to-front before flattening to requests", () => {
    const ops: BatchOp[] = [
      { type: "insert", index: 5, text: "a" },
      { type: "insert", index: 50, text: "b" },
      { type: "insert", index: 500, text: "c" },
    ];
    const reqs = buildBatchUpdateRequests(ops);
    const indices = reqs.map(
      (r) =>
        (r as { insertText: { location: { index: number } } }).insertText
          .location.index,
    );
    expect(indices).toEqual([500, 50, 5]);
  });
});
