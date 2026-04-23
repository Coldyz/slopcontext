import { describe, expect, it } from "vitest";

import {
  buildTextStyle,
  parseHexColor,
} from "../src/google/text-style.js";
import { findAllOccurrences, type GoogleDoc } from "../src/google/docs.js";

describe("parseHexColor", () => {
  it("maps #ff0000 to pure red", () => {
    expect(parseHexColor("#ff0000")).toEqual({ red: 1, green: 0, blue: 0 });
  });
  it("accepts hex without leading #", () => {
    expect(parseHexColor("00ff00")).toEqual({ red: 0, green: 1, blue: 0 });
  });
  it("maps greys symmetrically", () => {
    const c = parseHexColor("#808080");
    expect(c.red).toBeCloseTo(128 / 255);
    expect(c.red).toBe(c.green);
    expect(c.green).toBe(c.blue);
  });
});

describe("buildTextStyle", () => {
  it("returns empty fields when no style is set", () => {
    expect(buildTextStyle({})).toEqual({ textStyle: {}, fields: [] });
  });

  it("emits bold/italic flags with matching fields mask", () => {
    const { textStyle, fields } = buildTextStyle({ bold: true, italic: false });
    expect(textStyle).toEqual({ bold: true, italic: false });
    expect(fields).toEqual(["bold", "italic"]);
  });

  it("wraps foregroundColor as an rgbColor payload", () => {
    const { textStyle, fields } = buildTextStyle({ foregroundColor: "#ff0000" });
    expect(textStyle).toEqual({
      foregroundColor: { color: { rgbColor: { red: 1, green: 0, blue: 0 } } },
    });
    expect(fields).toEqual(["foregroundColor"]);
  });

  it("converts fontSize into magnitude + PT unit", () => {
    expect(buildTextStyle({ fontSize: 14 })).toEqual({
      textStyle: { fontSize: { magnitude: 14, unit: "PT" } },
      fields: ["fontSize"],
    });
  });

  it("uses weightedFontFamily for fontFamily and reports that as the field name", () => {
    const { textStyle, fields } = buildTextStyle({ fontFamily: "Courier New" });
    expect(textStyle).toEqual({
      weightedFontFamily: { fontFamily: "Courier New" },
    });
    expect(fields).toEqual(["weightedFontFamily"]);
  });

  it("passes link through as { url }", () => {
    const { textStyle, fields } = buildTextStyle({ link: "https://example.com" });
    expect(textStyle).toEqual({ link: { url: "https://example.com" } });
    expect(fields).toEqual(["link"]);
  });

  it("preserves a stable field ordering when many options are set", () => {
    const { fields } = buildTextStyle({
      bold: true,
      foregroundColor: "#112233",
      fontSize: 12,
      link: "https://example.com",
    });
    expect(fields).toEqual(["bold", "foregroundColor", "fontSize", "link"]);
  });
});

describe("findAllOccurrences", () => {
  const makeDoc = (runs: string[]): GoogleDoc => {
    let cursor = 1;
    const elements = runs.map((content) => {
      const startIndex = cursor;
      cursor += content.length;
      return { startIndex, endIndex: cursor, textRun: { content } };
    });
    return {
      documentId: "doc-123",
      title: "t",
      revisionId: "r",
      body: { content: [{ paragraph: { elements } }] },
    };
  };

  it("finds a single-run match with correct doc indices", () => {
    const doc = makeDoc(["hello world\n"]);
    expect(findAllOccurrences(doc, "world")).toEqual([
      { startIndex: 7, endIndex: 12 },
    ]);
  });

  it("finds matches that span across adjacent text runs", () => {
    const doc = makeDoc(["hel", "lo", " world"]);
    expect(findAllOccurrences(doc, "hello")).toEqual([
      { startIndex: 1, endIndex: 6 },
    ]);
  });

  it("finds all non-overlapping occurrences of a repeated term", () => {
    const doc = makeDoc(["foo bar foo baz foo"]);
    expect(findAllOccurrences(doc, "foo")).toEqual([
      { startIndex: 1, endIndex: 4 },
      { startIndex: 9, endIndex: 12 },
      { startIndex: 17, endIndex: 20 },
    ]);
  });

  it("honours matchCase=false", () => {
    const doc = makeDoc(["Hello HELLO hello"]);
    expect(findAllOccurrences(doc, "hello", false)).toHaveLength(3);
    expect(findAllOccurrences(doc, "hello", true)).toHaveLength(1);
  });

  it("returns an empty list when the needle is not present", () => {
    const doc = makeDoc(["the quick brown fox"]);
    expect(findAllOccurrences(doc, "cat")).toEqual([]);
  });
});
