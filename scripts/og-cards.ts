// Writes the share pictures (SEO pass S-03) for scripts/generate.ts: one 1200×630 PNG per page and language
// (scripts/share-cards.ts), drawn by scripts/og-card-layout.ts in the app's own faces as outlines, the colours read
// from design/tokens.css and the app's accent. Not precached (app/vite.config.ts, scripts/precache.ts).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";
import type { AppConfig } from "../app.config.ts";
import { resolveAccent } from "./accent.ts";
import { loadCardFace } from "./card-text.ts";
import { toRgb } from "./color-math.ts";
import { type CardAssets, type CardLogo, type CardPalette, drawCard } from "./og-card-layout.ts";
import { SHARE_CARD_FOLDER } from "./seo.ts";
import type { ShareCard } from "./share-cards.ts";

/** A light-theme colour of a `light-dark(oklch(…), …)` value: its first oklch(). */
const LIGHT_OKLCH = /^\s*light-dark\(\s*oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)/;

/**
 * Returns the light theme's colour of a token value as #RRGGBB (the renderer takes no oklch()).
 * @throws {@link Error} `OG_CARD_COLOR` when the value is not `light-dark(oklch(…), …)`
 */
export function lightHex(value: string): string {
  const match = LIGHT_OKLCH.exec(value);
  if (match === null) throw new Error(`OG_CARD_COLOR: "${value}" is not light-dark(oklch(…), …).`);
  const [lightness, chroma, hue] = [match[1], match[2], match[3]].map(Number) as [number, number, number]; // because the three groups are required
  return `#${toRgb([lightness / 100, chroma, hue]).map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/**
 * Returns a token's value from design/tokens.css.
 * @throws {@link Error} `OG_CARD_COLOR` when the file does not define it
 */
function tokenValue(tokensCss: string, name: string): string {
  const value = new RegExp(`${name}:\\s*([^;]+);`).exec(tokensCss)?.[1];
  if (value === undefined) throw new Error(`OG_CARD_COLOR: design/tokens.css has no ${name}.`);
  return value;
}

/**
 * Returns the cards' colours: the page background, text and secondary text of the light theme, and the accent as text —
 * the app's own accent when app.config sets one (scripts/accent.ts), else the tokens' default, as the app does.
 */
export function cardPalette(tokensCss: string, accent: AppConfig["accent"]): CardPalette {
  const light = (name: string): string => lightHex(tokenValue(tokensCss, name));
  return {
    background: light("--color-bg"),
    text: light("--color-text"),
    secondary: light("--color-text-secondary"),
    accent: accent === undefined ? light("--color-accent-text") : lightHex(resolveAccent(accent).text),
  };
}

/**
 * Returns the logo cut to its ink: the box the wizard covers inside its square viewBox, found by rendering it once, so
 * a card places the drawing itself and not the empty space around it.
 * @param logoSvg - app/public/logo.svg
 */
export async function cardLogo(logoSvg: string): Promise<CardLogo> {
  const side = Number(/viewBox="0 0 ([\d.]+)/.exec(logoSvg)?.[1] ?? "NaN");
  if (!Number.isFinite(side)) throw new Error('OG_CARD_LOGO: logo.svg needs a square viewBox="0 0 <size> <size>".');
  const size = 1024;
  const sized = logoSvg.replace(/<svg/, `<svg width="${String(size)}" height="${String(size)}"`);
  const { info } = await sharp(Buffer.from(sized)).trim({ threshold: 0 }).toBuffer({ resolveWithObject: true });
  const scale = side / size;
  const ink = { x: -(info.trimOffsetLeft ?? 0) * scale, y: -(info.trimOffsetTop ?? 0) * scale, width: info.width * scale, height: info.height * scale };
  return { inner: logoSvg.replace(/<svg[^>]*>/, "").replace("</svg>", ""), ink };
}

/** Returns a card as a PNG: a palette of at most 256 colours keeps each file small (flat background, few tones). */
export function cardPng(svg: string): Promise<Buffer> {
  return sharp(Buffer.from(svg)).png({ palette: true, quality: 90, effort: 10, compressionLevel: 9 }).toBuffer();
}

/** Where the cards' inputs are. */
export interface CardSources {
  /** The repo's root and app/public/ (the cards are written below it). */
  readonly root: string;
  readonly pub: string;
  readonly app: AppConfig;
}

/**
 * Returns the letter-spacing of large titles in em (design/tokens.css `--tracking-tight`, which the tool pages' H1 uses).
 * @throws {@link Error} `OG_CARD_TRACKING` when the token is missing or not in em
 */
export function titleTracking(tokensCss: string): number {
  const value = /^(-?[\d.]+)em$/.exec(tokenValue(tokensCss, "--tracking-tight").trim())?.[1];
  if (value === undefined) throw new Error("OG_CARD_TRACKING: design/tokens.css --tracking-tight must be a length in em.");
  return Number(value);
}

/**
 * Returns the leading of large titles (design/tokens.css `--leading-tight`): with it an umlaut never meets the descender
 * of the line above.
 * @throws {@link Error} `OG_CARD_LEADING` when the token is missing or not a plain number
 */
export function titleLeading(tokensCss: string): number {
  const value = Number(tokenValue(tokensCss, "--leading-tight").trim());
  if (!Number.isFinite(value) || value <= 0) throw new Error("OG_CARD_LEADING: design/tokens.css --leading-tight must be a plain number.");
  return value;
}

/** Returns the faces, logo, colours and leading every card is drawn with. */
export async function cardAssets({ root, pub, app }: CardSources): Promise<CardAssets> {
  const fontsDir = join(root, "app", "node_modules", "@fontsource");
  const tokensCss = readFileSync(join(root, "design", "tokens.css"), "utf8");
  return {
    display: loadCardFace({ fontsDir, name: "display", tracking: titleTracking(tokensCss) }),
    text: loadCardFace({ fontsDir, name: "text", tracking: 0 }),
    logo: await cardLogo(readFileSync(join(pub, "logo.svg"), "utf8")),
    palette: cardPalette(tokensCss, app.accent),
    leading: titleLeading(tokensCss),
  };
}

/**
 * Writes every card below app/public/ (the folder of the per-page ones is emptied first, so a page or language taken
 * off show leaves no picture behind) and returns each file with its size in bytes.
 */
export async function writeShareCards(sources: CardSources, cards: readonly ShareCard[]): Promise<readonly { readonly file: string; readonly bytes: number }[]> {
  const assets = await cardAssets(sources);
  rmSync(join(sources.pub, SHARE_CARD_FOLDER), { recursive: true, force: true });
  const written: { file: string; bytes: number }[] = [];
  for (const card of cards) {
    const png = await cardPng(drawCard(card, assets).svg);
    const path = join(sources.pub, card.file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, png);
    written.push({ file: card.file, bytes: png.length });
  }
  return written;
}
