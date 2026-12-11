// The share pictures (SEO pass S-03): scripts/share-cards.ts (which cards), card-text.ts (the faces as outlines),
// og-card-layout.ts (the layouts) and og-cards.ts (colours, logo, PNG). The cards are drawn from the real content.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import type { BoundingBox } from "opentype.js";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../app.config.ts";
import { CardGlyphError, textShape } from "./card-text.ts";
import { cardText } from "./card-wrap.ts";
import { CARD_MARGIN, CARD_MAX_LINES, CARD_MIN_SIZE, type CardAssets, type CardDrawing, drawCard } from "./og-card-layout.ts";
import { cardAssets, cardLogo, cardPalette, cardPng, lightHex, titleLeading, titleTracking } from "./og-cards.ts";
import { OG_IMAGE } from "./seo.ts";
import { type ShareCard, cardWords, homeCard, shareCardAlt, shareCards, toolCard } from "./share-cards.ts";
import { TOOL_PAGE_H1_MAX } from "./tool-page-fields.ts";
import { type ToolPage, parseToolPage } from "./tool-pages.ts";

const root = join(import.meta.dirname, "..");
const pub = join(root, "app", "public");
const tokensCss = readFileSync(join(root, "design", "tokens.css"), "utf8");
const pagesDir = join(root, "content", "pages");
const contentFiles = readdirSync(pagesDir).filter((name) => name.endsWith(".md"));
/** Every real tool page, parsed as generate.ts does. */
const pages: readonly ToolPage[] = contentFiles.map((name) => parseToolPage(name, readFileSync(join(pagesDir, name), "utf8"), app));
const cards = shareCards(app, pages);

let assets: CardAssets;
beforeAll(async () => {
  assets = await cardAssets({ root, pub, app });
});

/** The S-03 safe area: at least 60 px free on every side. */
const SAFE = { x1: 60, y1: 60, x2: OG_IMAGE.width - 60, y2: OG_IMAGE.height - 60 };
const isInside = (box: BoundingBox): boolean => box.x1 >= SAFE.x1 && box.y1 >= SAFE.y1 && box.x2 <= SAFE.x2 && box.y2 <= SAFE.y2;
/** The free space between two boxes (0 when they touch or overlap). */
const distance = (a: BoundingBox, b: BoundingBox): number => Math.max(0, Math.max(a.x1 - b.x2, b.x1 - a.x2), Math.max(a.y1 - b.y2, b.y1 - a.y2));

/** Checks what S-03 asks of every card: inside the safe area, readable sizes, few lines, the logo clear of every word. */
function expectWellLaidOut(card: ShareCard, drawing: CardDrawing): void {
  const where = `${card.file}: `;
  expect(isInside(drawing.logo), `${where}logo`).toBe(true);
  for (const line of drawing.lines) {
    expect(isInside(line.box), `${where}"${line.text}" ${JSON.stringify(line.box)}`).toBe(true);
    expect(line.size, `${where}"${line.text}"`).toBeGreaterThanOrEqual(CARD_MIN_SIZE);
    expect(distance(line.box, drawing.logo), `${where}"${line.text}" and the logo`).toBeGreaterThanOrEqual(16);
  }
  drawing.lines.forEach((line, i) => {
    for (const other of drawing.lines.slice(i + 1)) expect(distance(line.box, other.box), `${where}"${line.text}" / "${other.text}"`).toBeGreaterThan(0);
  });
  for (const role of ["name", "tagline", "title", "brand"] as const) expect(drawing.lines.filter((line) => line.role === role).length).toBeLessThanOrEqual(CARD_MAX_LINES);
  // Every word drawn, in order (a compound may break after its hyphen, so spaces are left out of the comparison), and
  // never a soft hyphen (cardText).
  expect(drawing.lines.map((line) => line.text).join("").replace(/\s/g, "")).toBe(cardText(cardWords(card).join("")).replace(/\s/g, ""));
}

describe("the share cards of the site", () => {
  it("are one per page and language on show: Home, then each tool page of app.config, with files of their own", () => {
    expect(cards).toHaveLength(app.languages.length * (1 + app.toolPages.length));
    expect(new Set(cards.map((card) => card.file)).size).toBe(cards.length);
    expect(cards.filter((card) => card.kind === "home").map((card) => card.file)).toEqual(["og-image.png", "og/home-bg.png", "og/home-de.png"]);
    expect(cards.find((card) => card.file === "og/quiz-maker-de.png")).toMatchObject({ kind: "tool", title: "Quiz erstellen: Quiz-Maker fürs Kneipenquiz" });
  });

  it("show each Home's own tagline: English as before, Bulgarian and German in their language", () => {
    expect(cards.filter((card) => card.kind === "home").map((card) => cardWords(card).join(" · "))).toEqual(["Quizmage · The Quiz Toolkit", "Quizmage · Всичко за куиз вечерта", "Quizmage · Alles für den Quizabend"]);
  });

  it("refuse to draw a tool page that has no version in a language (SHARE_CARD)", () => {
    expect(() => shareCards(app, pages.filter((page) => !(page.slug === "score-keeper" && page.lang === "bg")))).toThrow(/^SHARE_CARD: the tool page score-keeper has no bg version/);
  });

  it("never name Kahoot! — not in a card's words, its alt text or its file (DECISIONS D6)", () => {
    for (const card of cards) expect([...cardWords(card), shareCardAlt(card), card.file].join(" ")).not.toMatch(/kahoot/i);
  });

  it("are laid out inside the safe area, every word at least 56 px, at most three lines, the logo clear of the words", () => {
    for (const card of cards) expectWellLaidOut(card, drawCard(card, assets));
  });

  it("break the long German H1s after the colon and keep every H1 within three lines", () => {
    const linesOf = (file: string): readonly string[] => {
      const card = cards.find((c) => c.file === file);
      if (card?.kind !== "tool") throw new Error(`no tool card ${file}`);
      return drawCard(card, assets).lines.filter((line) => line.role === "title").map((line) => line.text);
    };
    expect(linesOf("og/quiz-maker-de.png")[0]).toBe("Quiz erstellen:");
    expect(linesOf("og/team-generator-de.png")[0]).toBe("Teams auslosen:");
    expect(linesOf("og/score-keeper-de.png")).toEqual(["Punkte zählen", "am Spieleabend"]);
  });

  it("keep a no-break space's words on one line and draw no soft hyphen", () => {
    const card = toolCard(app, { slug: "quiz-maker", lang: "de", h1: "Kneipen\u00ADquiz-Maker für 10\u00A0Teams und mehr" });
    const drawing = drawCard(card, assets);
    expectWellLaidOut(card, drawing);
    const titles = drawing.lines.filter((line) => line.role === "title").map((line) => line.text);
    expect(titles.some((line) => line.includes("10\u00A0Teams"))).toBe(true);
    expect(titles.join("")).not.toContain("\u00AD");
  });

  it("give a longer app name less size before its tagline runs out of room (Home fits both together)", () => {
    // At its largest, "Quiz Mage Tool Kit" took three lines and left the tagline too little height: OG_CARD_FIT.
    for (const lang of app.languages) {
      const card = { ...homeCard(app, lang), name: "Quiz Mage Tool Kit" };
      const drawing = drawCard(card, assets);
      expectWellLaidOut(card, drawing);
      expect(drawing.lines.filter((line) => line.role === "name").map((line) => line.text)).toEqual(["Quiz Mage", "Tool Kit"]);
    }
  });

  it("draw every word as outlines, so the renderer never looks for a font", () => {
    for (const card of cards) {
      const { svg } = drawCard(card, assets);
      expect(svg).not.toMatch(/<text|font-family|@font-face|<style/);
    }
  });

  it("render as 1200×630 PNGs of at most 60 KB each", async () => {
    for (const card of cards) {
      const png = await cardPng(drawCard(card, assets).svg);
      const { width, height, format } = await sharp(png).metadata();
      expect({ file: card.file, width, height, format }).toEqual({ file: card.file, width: OG_IMAGE.width, height: OG_IMAGE.height, format: "png" });
      expect(png.length, card.file).toBeLessThanOrEqual(60 * 1024);
    }
  }, 120_000);
});

/** The words of the content's headlines in every language: titles, H1s, buttons and section headings. */
const HEADLINE_WORDS = [
  ...new Set(
    contentFiles.flatMap((name) =>
      readFileSync(join(pagesDir, name), "utf8")
        .split("\n")
        .filter((line) => /^(?:title|h1|button): |^## /.test(line))
        .flatMap((line) => line.replace(/^(?:title|h1|button): |^## /, "").split(/\s+/))
        .filter((word) => /^\p{L}[\p{L}:-]*$/u.test(word)),
    ),
  ),
];
/** A headline of those words up to the longest H1 the content file takes (most of them near that limit). */
const headline = fc.array(fc.constantFrom(...HEADLINE_WORDS), { minLength: 1, maxLength: 24 }).map((words) =>
  words.reduce((text, word) => {
    const longer = text === "" ? word : `${text} ${word}`;
    return longer.length <= TOOL_PAGE_H1_MAX ? longer : text;
  }, ""),
);

describe("a tool page's card (property)", () => {
  it("fits any H1 the content file takes (up to its field limit) in three lines inside the safe area, at 56 px or more", () => {
    expect(HEADLINE_WORDS.length).toBeGreaterThan(100);
    expect(TOOL_PAGE_H1_MAX).toBe(60);
    fc.assert(
      fc.property(headline, (title) => {
        expect(title.length).toBeLessThanOrEqual(TOOL_PAGE_H1_MAX);
        const card = toolCard(app, { slug: "quiz-maker", lang: "de", h1: title });
        expectWellLaidOut(card, drawCard(card, assets));
      }),
      { numRuns: 300 },
    );
  });
});

describe("the faces drawn as outlines", () => {
  const CYRILLIC = Array.from("абвгдежзийклмнопрстуфхцчшщъьюяАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЮЯ");
  const GERMAN = Array.from("äöüßÄÖÜ„“");

  it("draw every Cyrillic letter and German umlaut with a glyph of its own, in both faces — never one box for all", () => {
    for (const face of [assets.display, assets.text]) {
      const outlines = [...CYRILLIC, ...GERMAN].map((letter) => textShape(face, { text: letter, x: 0, y: 100, size: 100 }).d);
      expect(outlines.every((d) => d.length > 20)).toBe(true);
      expect(new Set(outlines).size).toBe(outlines.length);
    }
  });

  it("stop the build on a character the faces lack (OG_CARD_GLYPH) instead of drawing a box", () => {
    expect(() => textShape(assets.display, { text: "Quiz 日本", x: 0, y: 0, size: 60 })).toThrow(CardGlyphError);
    expect(() => textShape(assets.text, { text: "🎲", x: 0, y: 0, size: 60 })).toThrow(/^OG_CARD_GLYPH: the text face has no glyph for "🎲" \(U\+1F3B2\)/);
  });

  it("render Cyrillic where the font says its ink is, like Latin, with no font on the machine involved", async () => {
    /** Renders one line of outlines on white and returns the box of its dark pixels. */
    const inkOf = async (text: string): Promise<{ readonly predicted: BoundingBox; readonly drawn: BoundingBox }> => {
      const shape = textShape(assets.display, { text, x: 40, y: 100, size: 60 });
      if (shape.box === undefined) throw new Error("nothing drawn");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="160"><rect width="1600" height="160" fill="#fff"/><path fill="#000" d="${shape.d}"/></svg>`;
      const { info } = await sharp(Buffer.from(svg)).trim({ background: "#fff" }).toBuffer({ resolveWithObject: true });
      const [x1, y1] = [-(info.trimOffsetLeft ?? 0), -(info.trimOffsetTop ?? 0)];
      return { predicted: shape.box, drawn: { x1, y1, x2: x1 + info.width, y2: y1 + info.height } };
    };
    for (const text of ["Създател на куизове", "Броене на точки", "Pub quiz maker", "Punkte zählen fürs Spiel"]) {
      const { predicted, drawn } = await inkOf(text);
      for (const side of ["x1", "y1", "x2", "y2"] as const) expect(Math.abs(drawn[side] - predicted[side]), `${text} ${side}`).toBeLessThanOrEqual(2);
      expect(drawn.x2 - drawn.x1, text).toBeGreaterThan(400);
    }
  });
});

describe("the cards' colours, logo and letter-spacing", () => {
  it("come from design/tokens.css (light theme) and the app's accent", () => {
    expect(lightHex("light-dark(oklch(97.1% 0.003 286.4), oklch(0% 0 0))")).toBe("#F5F5F7");
    expect(cardPalette(tokensCss, app.accent)).toMatchObject({ background: "#F5F5F7", text: "#1D1D1F", secondary: "#6E6E73" });
    expect(cardPalette(tokensCss, app.accent).accent).not.toBe(cardPalette(tokensCss, undefined).accent);
    expect(cardPalette(tokensCss, undefined).accent).toBe(lightHex("light-dark(oklch(52.2% 0.177 255.8), x)"));
    expect(() => lightHex("#00804F")).toThrow(/^OG_CARD_COLOR/);
    expect(titleTracking(tokensCss)).toBe(-0.022);
    expect(titleLeading(tokensCss)).toBe(1.2);
  });

  it("cuts the logo to its ink: a box inside the square, taller than wide", async () => {
    const logo = await cardLogo(readFileSync(join(pub, "logo.svg"), "utf8"));
    expect(logo.ink.x).toBeGreaterThanOrEqual(0);
    expect(logo.ink.y).toBeGreaterThanOrEqual(0);
    expect(logo.ink.x + logo.ink.width).toBeLessThanOrEqual(512);
    expect(logo.ink.height).toBeGreaterThan(logo.ink.width);
    expect(logo.inner).not.toMatch(/^<svg/);
    await expect(cardLogo("<svg></svg>")).rejects.toThrow(/^OG_CARD_LOGO/);
  });

  it("keeps the margin of the layouts at 60 px or more", () => {
    expect(CARD_MARGIN).toBeGreaterThanOrEqual(60);
  });
});
