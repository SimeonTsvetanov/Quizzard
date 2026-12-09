// Only the language on show is loaded (languages PLAN G-07): English comes with the sheet, every other dictionary
// arrives on request, and one that does not arrive is reported to the caller — never a silent English.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { de } from "../src/i18n/de.ts";
import { en } from "../src/i18n/en.ts";

beforeEach(() => { vi.resetModules(); });

describe("the sheet's dictionaries", () => {
  it("English is there from the start; German only once it is loaded", async () => {
    const { createTranslator, loadLanguage } = await import("../src/i18n/translate.ts");
    expect(createTranslator("de")("addLine")).toBe(en.addLine);
    await expect(loadLanguage("en")).resolves.toBe(true);
    await expect(loadLanguage("de")).resolves.toBe(true);
    expect(createTranslator("de")("addLine")).toBe(de.addLine);
    expect(createTranslator("de")("round", { n: 2 })).toBe(de.round.replace("{{n}}", "2"));
  });

  it("a dictionary that does not arrive is reported, and the translator stays English", async () => {
    vi.doMock("../src/i18n/bg.ts", () => { throw new Error("Failed to fetch dynamically imported module"); });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { createTranslator, loadLanguage } = await import("../src/i18n/translate.ts");
    await expect(loadLanguage("bg")).resolves.toBe(false);
    expect(error).toHaveBeenCalledWith("LANGUAGE_CHUNK_FAILED: answer sheet bg —", expect.any(Error));
    expect(createTranslator("bg")("addLine")).toBe(en.addLine);
  });

  // docs/languages/GLOSSARY-de.md: German says "du"; "Ihre Antworten …" read as the formal "your" (layout review 2026-12-09).
  it("German never addresses the person formally", () => {
    for (const [key, text] of Object.entries(de)) expect(text, key).not.toMatch(/(^|[^\p{L}])(Sie|Ihre?[mnrs]?|Ihnen)([^\p{L}]|$)/u);
  });
});
