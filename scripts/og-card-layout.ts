// The two layouts of the share pictures (SEO pass S-03): Home's (a large logo, the name, the tagline) and a tool page's
// (its H1 in large letters over the brand line: logo + name). Pure: returns the SVG with every word as outlines
// (scripts/card-text.ts) and the boxes of what it drew, which the tests hold inside the safe area.
import type { BoundingBox } from "opentype.js";
import { type CardFace, textShape, textWidth } from "./card-text.ts";
import { CardFitError, blockHeight, fitText } from "./card-wrap.ts";
import { OG_IMAGE } from "./seo.ts";
import type { HomeCard, ShareCard, ToolCard } from "./share-cards.ts";

/** The card's colours, as #RRGGBB (scripts/og-cards.ts reads them from design/tokens.css and the app's accent). */
export interface CardPalette {
  readonly background: string;
  readonly text: string;
  readonly secondary: string;
  readonly accent: string;
}

/** The logo: the inside of its SVG and the box of its ink in the SVG's own units. */
export interface CardLogo {
  readonly inner: string;
  readonly ink: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** What a card is drawn with. */
export interface CardAssets {
  readonly display: CardFace;
  readonly text: CardFace;
  readonly logo: CardLogo;
  readonly palette: CardPalette;
  /** Baseline to baseline of a block's lines, in em (design/tokens.css `--leading-tight`, as the pages' large titles). */
  readonly leading: number;
}

/** What a line of a card is: Home's name or tagline, a tool page's H1 or its brand line's name. */
export type CardLineRole = "name" | "tagline" | "title" | "brand";

/** A drawn line of words: its role, text, size in pixels and the box of its ink. */
export interface CardLine {
  readonly role: CardLineRole;
  readonly text: string;
  readonly size: number;
  readonly box: BoundingBox;
}

/** A drawn card: its SVG, each line of words and the logo's box, in pixels. */
export interface CardDrawing {
  readonly svg: string;
  readonly lines: readonly CardLine[];
  readonly logo: BoundingBox;
}

/** The free space kept on every side, in pixels (S-03: at least 60). */
export const CARD_MARGIN = 64;
/** The smallest font size of a card's large words, in pixels: still readable in a chat's preview (S-03). */
export const CARD_MIN_SIZE = 56;
/** The most lines a headline or tagline takes. */
export const CARD_MAX_LINES = 3;
const { width: W, height: H } = OG_IMAGE;
/** The largest sizes: Home's name, its tagline and a tool page's H1 (one short H1 line is then about as wide as the card). */
const NAME_MAX = 128;
const TAGLINE_MAX = 68;
const TITLE_MAX = 112;
/** Home: between the logo and the words, and between the name and the tagline. */
const LOGO_GAP = 64;
const TAGLINE_GAP = 28;
/** A tool page: the brand line's logo height, the space after the logo and above the brand line. */
const BRAND_LOGO = 104;
const BRAND_GAP = 20;
const TITLE_GAP = 48;

/** A box for a text block: its left edge, width and the height it may take, in pixels; the largest size to try; its leading. */
interface Place {
  readonly x: number;
  readonly width: number;
  readonly height: number;
  readonly maxSize: number;
  readonly leading: number;
}

/** A text fitted into its place: size, lines and the block's height in pixels. */
interface FittedBlock {
  readonly face: CardFace;
  readonly x: number;
  readonly size: number;
  readonly lines: readonly string[];
  readonly height: number;
  readonly leading: number;
}

/** A drawn text block: one `<path>` per line, and each line. */
interface DrawnBlock {
  readonly paths: readonly string[];
  readonly lines: readonly CardLine[];
}

/** Fits a text into its place (scripts/card-wrap.ts) at the card's floor size or larger. */
function fitBlock(face: CardFace, text: string, place: Place): FittedBlock {
  const geometry = { lineHeight: place.leading, lineBox: face.ascent + face.descent };
  const fitted = fitText({ text, measure: (t) => textWidth(face, t), width: place.width, height: place.height, maxLines: CARD_MAX_LINES, maxSize: place.maxSize, minSize: CARD_MIN_SIZE, ...geometry });
  return { face, x: place.x, size: fitted.size, lines: fitted.lines, height: blockHeight(geometry, fitted.lines.length, fitted.size), leading: place.leading };
}

/** Draws a fitted block with its top at `top`, left-aligned, in one colour. */
function drawBlock(block: FittedBlock, { role, top, fill }: { readonly role: CardLineRole; readonly top: number; readonly fill: string }): DrawnBlock {
  const drawn = block.lines.map((line, i) => {
    const shape = textShape(block.face, { text: line, x: block.x, y: top + block.size * (block.face.ascent + i * block.leading), size: block.size });
    if (shape.box === undefined) throw new Error(`OG_CARD_FIT: the line "${line}" draws nothing.`);
    return { line: { role, text: line, size: block.size, box: shape.box }, path: `<path fill="${fill}" d="${shape.d}"/>` };
  });
  return { paths: drawn.map((part) => part.path), lines: drawn.map((part) => part.line) };
}

/** The logo scaled to `height` pixels of ink, its ink's top left at (x, y). */
function logoSvg(logo: CardLogo, { x, y, height }: { readonly x: number; readonly y: number; readonly height: number }): { readonly svg: string; readonly box: BoundingBox } {
  const width = (height * logo.ink.width) / logo.ink.height;
  const viewBox = [logo.ink.x, logo.ink.y, logo.ink.width, logo.ink.height].map(String).join(" ");
  return { svg: `<svg x="${String(x)}" y="${String(y)}" width="${width.toFixed(1)}" height="${String(height)}" viewBox="${viewBox}">${logo.inner}</svg>`, box: { x1: x, y1: y, x2: x + width, y2: y + height } };
}

/** Wraps the parts in the card's SVG on its background. */
function cardSvg(palette: CardPalette, parts: readonly string[]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(W)}" height="${String(H)}" viewBox="0 0 ${String(W)} ${String(H)}"><rect width="${String(W)}" height="${String(H)}" fill="${palette.background}"/>${parts.join("")}</svg>`;
}

/**
 * Fits Home's name and tagline into one column together: the name as large as it goes while the tagline still fits in
 * the space it leaves, so a long name gives up size before the tagline fails to fit.
 * @throws {@link CardFitError} when the tagline does not fit beside the name even at the name's floor size
 */
function fitNameAndTagline(card: HomeCard, assets: CardAssets, column: Omit<Place, "maxSize">): { readonly name: FittedBlock; readonly tagline: FittedBlock } {
  for (let maxSize = NAME_MAX; ; ) {
    const name = fitBlock(assets.display, card.name, { ...column, maxSize });
    try {
      return { name, tagline: fitBlock(assets.text, card.tagline, { ...column, height: column.height - name.height - TAGLINE_GAP, maxSize: TAGLINE_MAX }) };
    } catch (error: unknown) {
      // because a smaller name leaves the tagline more room; at the floor there is nothing left to give
      if (!(error instanceof CardFitError) || name.size <= CARD_MIN_SIZE) throw error;
      maxSize = name.size - 1;
    }
  }
}

/** Draws Home's card: the logo as tall as the safe area on the left; the name and the tagline beside it, centred. */
function homeDrawing(card: HomeCard, assets: CardAssets): CardDrawing {
  const logo = logoSvg(assets.logo, { x: CARD_MARGIN, y: CARD_MARGIN, height: H - 2 * CARD_MARGIN });
  const x = logo.box.x2 + LOGO_GAP;
  const { name, tagline } = fitNameAndTagline(card, assets, { x, width: W - CARD_MARGIN - x, height: H - 2 * CARD_MARGIN, leading: assets.leading });
  const top = (H - name.height - TAGLINE_GAP - tagline.height) / 2;
  const drawnName = drawBlock(name, { role: "name", top, fill: assets.palette.text });
  const drawnTagline = drawBlock(tagline, { role: "tagline", top: top + name.height + TAGLINE_GAP, fill: assets.palette.secondary });
  return { svg: cardSvg(assets.palette, [logo.svg, ...drawnName.paths, ...drawnTagline.paths]), lines: [...drawnName.lines, ...drawnTagline.lines], logo: logo.box };
}

/** Draws the brand line of a tool page's card: the logo at the bottom left and the name beside it, its ink centred on the logo. */
function brandLine(card: ToolCard, assets: CardAssets): { readonly logo: ReturnType<typeof logoSvg>; readonly name: DrawnBlock } {
  const logo = logoSvg(assets.logo, { x: CARD_MARGIN, y: H - CARD_MARGIN - BRAND_LOGO, height: BRAND_LOGO });
  const inkAtZero = textShape(assets.display, { text: card.name, x: 0, y: 0, size: CARD_MIN_SIZE }).box;
  if (inkAtZero === undefined) throw new Error("OG_CARD_FIT: the app's name draws nothing.");
  const baseline = (logo.box.y1 + logo.box.y2) / 2 - (inkAtZero.y1 + inkAtZero.y2) / 2;
  const shape = textShape(assets.display, { text: card.name, x: logo.box.x2 + BRAND_GAP, y: baseline, size: CARD_MIN_SIZE });
  if (shape.box === undefined) throw new Error("OG_CARD_FIT: the app's name draws nothing.");
  return { logo, name: { paths: [`<path fill="${assets.palette.accent}" d="${shape.d}"/>`], lines: [{ role: "brand", text: card.name, size: CARD_MIN_SIZE, box: shape.box }] } };
}

/** Draws a tool page's card: the H1 as large as fits, centred in the space above the brand line. */
function toolDrawing(card: ToolCard, assets: CardAssets): CardDrawing {
  const brand = brandLine(card, assets);
  const area = { x: CARD_MARGIN, width: W - 2 * CARD_MARGIN, height: brand.logo.box.y1 - TITLE_GAP - CARD_MARGIN, maxSize: TITLE_MAX, leading: assets.leading };
  const title = fitBlock(assets.display, card.title, area);
  const drawnTitle = drawBlock(title, { role: "title", top: CARD_MARGIN + (area.height - title.height) / 2, fill: assets.palette.text });
  return { svg: cardSvg(assets.palette, [...drawnTitle.paths, brand.logo.svg, ...brand.name.paths]), lines: [...drawnTitle.lines, ...brand.name.lines], logo: brand.logo.box };
}

/** Draws a share picture as SVG; every word is an outline, so no font is looked up when it is rendered. */
export function drawCard(card: ShareCard, assets: CardAssets): CardDrawing {
  return card.kind === "home" ? homeDrawing(card, assets) : toolDrawing(card, assets);
}
