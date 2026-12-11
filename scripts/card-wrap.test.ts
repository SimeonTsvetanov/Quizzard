// The share pictures' line breaking (scripts/card-wrap.ts, SEO pass S-03): the real headline face measures the words,
// so the examples are the cards Moni sees; the property holds for any text — fitted inside the box or refused, never cut.
import { join } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadCardFace, textWidth } from "./card-text.ts";
import { CardFitError, blockHeight, cardText, fitText, type FitRequest } from "./card-wrap.ts";

const display = loadCardFace({ fontsDir: join(import.meta.dirname, "..", "app", "node_modules", "@fontsource"), name: "display", tracking: -0.022 });

/** A headline box like a tool page card's: 1072 × 350 px, at most three lines of 56–112 px. */
function box(text: string, overrides: Partial<FitRequest> = {}): FitRequest {
  return { text, measure: (t) => textWidth(display, t), width: 1072, height: 350, maxLines: 3, maxSize: 112, minSize: 56, lineHeight: 1.12, lineBox: display.ascent + display.descent, ...overrides };
}

describe("fitText", () => {
  it("keeps a short headline on one line rather than leaving its last word alone (\"Pub quiz maker\")", () => {
    const fitted = fitText(box("Pub quiz maker"));
    expect(fitted.lines).toEqual(["Pub quiz maker"]);
    expect(fitted.size).toBeGreaterThan(100);
  });

  it("breaks a long German headline after its colon first, in at most three lines", () => {
    const fitted = fitText(box("Quiz erstellen: Quiz-Maker fürs Kneipenquiz"));
    expect(fitted.lines[0]).toBe("Quiz erstellen:");
    expect(fitted.lines.length).toBeLessThanOrEqual(3);
    expect(fitted.lines.join(" ")).toBe("Quiz erstellen: Quiz-Maker fürs Kneipenquiz");
    expect(fitText(box("Teams auslosen: Team-Generator per Zufall")).lines[0]).toBe("Teams auslosen:");
  });

  it("breaks into even lines: no word alone on the last line when two even lines are as large", () => {
    expect(fitText(box("Score keeper for game night")).lines).toEqual(["Score keeper", "for game night"]);
    expect(fitText(box("Punkte zählen am Spieleabend")).lines).toEqual(["Punkte zählen", "am Spieleabend"]);
    expect(fitText(box("Създател на куизове")).lines).toEqual(["Създател", "на куизове"]);
  });

  it("breaks a compound after its hyphen only when no break between words fits", () => {
    // Narrower than "Team-Generator" at the floor size: the compound cannot stay whole.
    const narrow = { width: textWidth(display, "Team-Generator") * 56 - 10, maxSize: 70 };
    const fitted = fitText(box("Team-Generator per Zufall", narrow));
    expect(fitted.lines[0]).toBe("Team-");
    expect(fitted.joins[0]).toBe("");
    expect(fitted.lines.reduce((text, line, i) => `${text}${fitted.joins[i - 1] ?? ""}${line}`)).toBe("Team-Generator per Zufall");
    expect(fitText(box("Team-Generator per Zufall"))).toMatchObject({ lines: ["Team-Generator", "per Zufall"], joins: [" "] });
    expect(fitText(box("Quiz-Maker", { maxSize: 70 }))).toEqual({ size: 70, lines: ["Quiz-Maker"], joins: [] });
  });

  it("never breaks at a no-break space (U+00A0): \"10\u00A0Teams\" stays on one line", () => {
    const headline = "Ein Quiz für 10\u00A0Teams und mehr";
    const narrow = { width: textWidth(display, "Ein Quiz für 10") * 56 + 4, maxSize: 56 };
    const fitted = fitText(box(headline, narrow));
    expect(fitted.lines.length).toBeGreaterThan(1);
    expect(fitted.lines.some((line) => line.includes("10\u00A0Teams"))).toBe(true);
    expect(fitted.lines.reduce((text, line, i) => `${text}${fitted.joins[i - 1] ?? ""}${line}`)).toBe(headline);
  });

  it("never draws a soft hyphen (U+00AD): it is left out, and a compound breaks after its own hyphen", () => {
    expect(cardText("Kneipen\u00ADquiz-Maker")).toBe("Kneipenquiz-Maker");
    expect(fitText(box("Kneipen\u00ADquiz-Maker", { maxSize: 70 })).lines).toEqual(["Kneipenquiz-Maker"]);
    const narrow = { width: textWidth(display, "Kneipenquiz-") * 56 + 4, maxSize: 56 };
    expect(fitText(box("Kneipen\u00ADquiz-Maker", narrow)).lines).toEqual(["Kneipenquiz-", "Maker"]);
  });

  it("keeps a text that fits on one line whole, its colon too", () => {
    expect(fitText(box("Quiz: go", { maxSize: 60 })).lines).toEqual(["Quiz: go"]);
  });

  it("refuses with OG_CARD_FIT, never cuts or shrinks below the floor, a text too long for the box", () => {
    const tooLong = box("Mannschaftsaufstellungszufallsgenerator", { width: 600 });
    expect(() => fitText(tooLong)).toThrow(CardFitError);
    expect(() => fitText(tooLong)).toThrow(/^OG_CARD_FIT: .*shorten it\.$/);
    expect(() => fitText(box("Ш Ш Ш Ш Ш", { width: 100, maxLines: 2 }))).toThrow(CardFitError);
  });

  it("measures a block from the first line's top to the last line's bottom", () => {
    expect(blockHeight({ lineHeight: 1.1, lineBox: 1.2 }, 1, 100)).toBeCloseTo(120);
    expect(blockHeight({ lineHeight: 1.1, lineBox: 1.2 }, 3, 100)).toBeCloseTo(340);
  });
});

/** Letters of the languages on show, with the punctuation a headline uses, a no-break space and a soft hyphen. */
const LETTERS = Array.from("abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜабвгдежзийклмнопрстуфхцчшщъьюяАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЮЯ-:\u00A0\u00AD");
/** A text of words of those letters, one space apart. */
const text = fc.array(fc.array(fc.constantFrom(...LETTERS), { minLength: 1, maxLength: 16 }).map((letters) => letters.join("")), { minLength: 1, maxLength: 10 }).map((words) => words.join(" "));

describe("fitText (property)", () => {
  it("either fits a text inside the box — at least the floor size, at most three lines, every word kept in order, no soft hyphen — or refuses it with OG_CARD_FIT", () => {
    fc.assert(
      fc.property(text, (headline) => {
        const request = box(headline);
        let fitted;
        try {
          fitted = fitText(request);
        } catch (error: unknown) {
          expect(error).toBeInstanceOf(CardFitError);
          return;
        }
        expect(fitted.size).toBeGreaterThanOrEqual(request.minSize);
        expect(fitted.size).toBeLessThanOrEqual(request.maxSize);
        expect(fitted.lines.length).toBeGreaterThanOrEqual(1);
        expect(fitted.lines.length).toBeLessThanOrEqual(request.maxLines);
        expect(fitted.joins).toHaveLength(fitted.lines.length - 1);
        expect(fitted.lines.reduce((text, line, i) => `${text}${fitted.joins[i - 1] ?? ""}${line}`)).toBe(cardText(headline).trim().split(/[ \t\n\r\f]+/).join(" "));
        expect(fitted.lines.join("")).not.toContain("\u00AD");
        for (const line of fitted.lines) expect(textWidth(display, line) * fitted.size).toBeLessThanOrEqual(request.width + 1e-6);
        expect(blockHeight(request, fitted.lines.length, fitted.size)).toBeLessThanOrEqual(request.height);
      }),
      { numRuns: 60 },
    );
  });
});
