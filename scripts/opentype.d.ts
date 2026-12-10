// The part of opentype.js 2.0 the share pictures use (scripts/card-text.ts; the package ships no type declarations):
// read a WOFF font, measure a line and turn it into outlines.
declare module "opentype.js" {
  /** A box in SVG coordinates (y grows downwards). */
  export interface BoundingBox {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  }

  /** One drawing command of a path, in SVG coordinates. */
  export type PathCommand =
    | { readonly type: "M" | "L"; readonly x: number; readonly y: number }
    | { readonly type: "Q"; readonly x1: number; readonly y1: number; readonly x: number; readonly y: number }
    | { readonly type: "C"; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly x: number; readonly y: number }
    | { readonly type: "Z" };

  /** The outlines of a text. (Its toPathData() is not used: it writes NaN for some coordinates.) */
  export interface Path {
    readonly commands: readonly PathCommand[];
    getBoundingBox(): BoundingBox;
  }

  /** How a text is set: `letterSpacing` in em, added after every glyph. */
  export interface RenderOptions {
    readonly letterSpacing?: number;
  }

  /** A parsed font. */
  export interface Font {
    readonly unitsPerEm: number;
    readonly ascender: number;
    readonly descender: number;
    /** Whether the font has its own glyph for the character (not `.notdef`). */
    hasChar(char: string): boolean;
    /** The outlines of `text` with its left end at `x` and its baseline at `y`; kerning on. */
    getPath(text: string, x: number, y: number, fontSize: number, options?: RenderOptions): Path;
    /** How far `text` advances at `fontSize`, kerning included (and the letter-spacing after each glyph, the last too). */
    getAdvanceWidth(text: string, fontSize: number, options?: RenderOptions): number;
  }

  /** Reads a TTF, OTF or WOFF (not WOFF2) file. */
  export function parse(buffer: ArrayBuffer): Font;
}
