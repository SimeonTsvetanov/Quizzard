// The words of the share pictures as outlines (SEO pass S-03, scripts/og-cards.ts): the app's own faces, read from
// the WOFF files of the same @fontsource packages the site serves, are turned into SVG paths here. The renderer then
// draws shapes and never looks for a font, so a card comes out the same on every machine, CI's runner included.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { BoundingBox, Font, PathCommand } from "opentype.js";
import type { FontSubset } from "./page-fonts.ts";

// because opentype.js 2.0 is CommonJS for Node (its ESM build is named only by "module", which Node ignores, and has no
// default export): require() loads the same file in `node scripts/generate.ts` and in Vitest
const { parse } = createRequire(import.meta.url)("opentype.js") as { readonly parse: (buffer: ArrayBuffer) => Font };

/** The two faces of a card: Unbounded for the name and the headline, Manrope for the tagline (design/tokens.css). */
export type CardFaceName = "display" | "text";

/** A face of a card: its subset files, each drawing the characters the others lack. */
export interface CardFace {
  readonly name: CardFaceName;
  readonly fonts: readonly Font[];
  /** Highest and lowest point of the face's letters, in em (accents and descenders included). */
  readonly ascent: number;
  readonly descent: number;
  /** Space added after every letter, in em (negative: tighter), as the page's CSS letter-spacing. */
  readonly tracking: number;
}

/** A text as outlines: the SVG path and the box its ink covers (undefined for a text of spaces only). */
export interface TextShape {
  readonly d: string;
  readonly box: BoundingBox | undefined;
}

/** A character no subset of the face draws: the card would show a box, so the build stops (`OG_CARD_GLYPH`). */
export class CardGlyphError extends Error {
  readonly code = "OG_CARD_GLYPH";
}

const FACE_FILES: Readonly<Record<CardFaceName, { readonly pkg: string; readonly weight: number }>> = {
  display: { pkg: "unbounded", weight: 700 },
  text: { pkg: "manrope", weight: 600 },
};
/** The subsets the languages on show are written in (scripts/page-fonts.ts serves the same two). */
const SUBSETS: readonly FontSubset[] = ["latin", "cyrillic"];

/** Reads a font file into the ArrayBuffer opentype.js takes. */
function readFont(path: string): Font {
  const bytes = readFileSync(path);
  return parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

/** Where a face's files are and how it is set. */
export interface CardFaceSource {
  /** The `@fontsource` folder of node_modules. */
  readonly fontsDir: string;
  readonly name: CardFaceName;
  /** Letter-spacing in em (design/tokens.css `--tracking-tight` for large titles); 0 for none. */
  readonly tracking: number;
}

/** Loads a face of the cards from @fontsource's WOFF files (opentype.js reads WOFF, not WOFF2; same fonts, same version). */
export function loadCardFace({ fontsDir, name, tracking }: CardFaceSource): CardFace {
  const { pkg, weight } = FACE_FILES[name];
  const fonts = SUBSETS.map((subset) => readFont(join(fontsDir, pkg, "files", `${pkg}-${subset}-${String(weight)}-normal.woff`)));
  const em = (value: (font: Font) => number): number => Math.max(...fonts.map((font) => value(font) / font.unitsPerEm));
  return { name, fonts, ascent: em((font) => font.ascender), descent: em((font) => -font.descender), tracking };
}

/** One stretch of a text that a single subset draws. */
interface Run {
  readonly font: Font;
  readonly text: string;
}

/**
 * Splits a text into runs, each drawn by the first subset that has all its characters; a space stays with the run
 * before it.
 * @throws {@link CardGlyphError} when no subset has a character
 */
function runsOf(face: CardFace, text: string): readonly Run[] {
  const runs: { font: Font; text: string }[] = [];
  for (const char of text) {
    const last = runs.at(-1);
    if (last !== undefined && (char === " " || last.font.hasChar(char))) {
      last.text += char;
      continue;
    }
    const font = face.fonts.find((f) => f.hasChar(char));
    if (font === undefined) throw new CardGlyphError(`OG_CARD_GLYPH: the ${face.name} face has no glyph for "${char}" (U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase()}) in "${text}".`);
    runs.push({ font, text: char });
  }
  return runs;
}

/** Returns how far a text advances in the face, in em (multiply by the size for pixels). */
export function textWidth(face: CardFace, text: string): number {
  return runsOf(face, text).reduce((width, run) => width + run.font.getAdvanceWidth(run.text, 1, { letterSpacing: face.tracking }), 0);
}

/** A line to draw: its text, its left end and baseline (`x`, `y`) and its font size, in pixels. */
export interface LineToDraw {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/** Returns a line of text as outlines. */
export function textShape(face: CardFace, { text, x: left, y: baseline, size }: LineToDraw): TextShape {
  let x = left;
  const parts: string[] = [];
  let box: BoundingBox | undefined;
  for (const run of runsOf(face, text)) {
    const path = run.font.getPath(run.text, x, baseline, size, { letterSpacing: face.tracking });
    const d = pathData(path.commands);
    if (d !== "") {
      parts.push(d);
      box = union(box, path.getBoundingBox());
    }
    x += run.font.getAdvanceWidth(run.text, size, { letterSpacing: face.tracking });
  }
  return { d: parts.join(""), box };
}

/** Returns a coordinate rounded to a tenth of a pixel, as SVG writes it. */
function coordinate(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`OG_CARD_PATH: a glyph has the coordinate ${String(value)}.`);
  return String(Math.round(value * 10) / 10);
}

/**
 * Returns the `d` attribute of a path. Written here because opentype.js 2.0's toPathData() turns a coordinate with a
 * tiny fraction (1e-7) into NaN, which ends the drawing of the whole path at that point.
 */
function pathData(commands: readonly PathCommand[]): string {
  return commands
    .map((c) => {
      switch (c.type) {
        case "M":
        case "L":
          return `${c.type}${coordinate(c.x)} ${coordinate(c.y)}`;
        case "Q":
          return `Q${[c.x1, c.y1, c.x, c.y].map(coordinate).join(" ")}`;
        case "C":
          return `C${[c.x1, c.y1, c.x2, c.y2, c.x, c.y].map(coordinate).join(" ")}`;
        case "Z":
          return "Z";
        default:
          return c satisfies never;
      }
    })
    .join("");
}

/** Returns the box around both boxes. */
function union(a: BoundingBox | undefined, b: BoundingBox): BoundingBox {
  if (a === undefined) return b;
  return { x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2) };
}
