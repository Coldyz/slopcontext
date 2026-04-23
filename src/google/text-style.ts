import { z } from "zod";

export const TextStyleSchema = z.object({
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  strikethrough: z.boolean().optional(),
  foregroundColor: z
    .string()
    .regex(/^#?[0-9a-fA-F]{6}$/)
    .optional()
    .describe("Hex color for text, e.g. #ff0000."),
  backgroundColor: z
    .string()
    .regex(/^#?[0-9a-fA-F]{6}$/)
    .optional()
    .describe("Hex color for highlight, e.g. #ffff00."),
  fontSize: z
    .number()
    .positive()
    .optional()
    .describe("Font size in points."),
  fontFamily: z.string().optional().describe('Font family, e.g. "Arial".'),
  link: z.string().url().optional().describe("URL to link the text to."),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

export function parseHexColor(hex: string): {
  red: number;
  green: number;
  blue: number;
} {
  const clean = hex.replace(/^#/, "");
  return {
    red: parseInt(clean.slice(0, 2), 16) / 255,
    green: parseInt(clean.slice(2, 4), 16) / 255,
    blue: parseInt(clean.slice(4, 6), 16) / 255,
  };
}

// Translate our TextStyle into the Docs API's textStyle object + fields mask.
// Field order is stable (matches the iteration order below) so that tests and
// diffs don't shift when unrelated fields are added later.
export function buildTextStyle(style: TextStyle): {
  textStyle: Record<string, unknown>;
  fields: string[];
} {
  const textStyle: Record<string, unknown> = {};
  const fields: string[] = [];

  for (const key of ["bold", "italic", "underline", "strikethrough"] as const) {
    const value = style[key];
    if (value !== undefined) {
      textStyle[key] = value;
      fields.push(key);
    }
  }
  if (style.foregroundColor !== undefined) {
    textStyle.foregroundColor = {
      color: { rgbColor: parseHexColor(style.foregroundColor) },
    };
    fields.push("foregroundColor");
  }
  if (style.backgroundColor !== undefined) {
    textStyle.backgroundColor = {
      color: { rgbColor: parseHexColor(style.backgroundColor) },
    };
    fields.push("backgroundColor");
  }
  if (style.fontSize !== undefined) {
    textStyle.fontSize = { magnitude: style.fontSize, unit: "PT" };
    fields.push("fontSize");
  }
  if (style.fontFamily !== undefined) {
    textStyle.weightedFontFamily = { fontFamily: style.fontFamily };
    fields.push("weightedFontFamily");
  }
  if (style.link !== undefined) {
    textStyle.link = { url: style.link };
    fields.push("link");
  }

  return { textStyle, fields };
}
