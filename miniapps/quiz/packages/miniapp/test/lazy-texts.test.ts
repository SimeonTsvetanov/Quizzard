// The AI windows' English texts are not in the creator's first open: they arrive with the windows (screens/ai/texts.ts)
// and are handed to the translator before a window is drawn. Until then only the buttons that open a window have words.
import { describe, expect, it, vi } from "vitest";
import { en } from "../src/i18n/en.ts";
import { enAi } from "../src/i18n/en-ai.ts";
import { enFirst } from "../src/i18n/en-first.ts";
import type * as TranslateModule from "../src/i18n/translate.ts";

/** A fresh copy of the translator: nothing added yet. */
async function fresh(): Promise<typeof TranslateModule> {
  vi.resetModules();
  return import("../src/i18n/translate.ts");
}

describe("the English texts of the AI windows", () => {
  it("are whole in `en`: the first open's start and the windows' rest, no key twice", () => {
    expect(Object.keys(en.ai).sort()).toEqual([...Object.keys(enFirst.ai), ...Object.keys(enAi.ai)].sort());
    expect(Object.keys(enFirst.ai).filter((key) => key in enAi.ai)).toEqual([]);
  });

  it("the first open has the words of every AI button, of the window that did not load and of the note's close", () => {
    expect(Object.keys(enFirst.ai).sort()).toEqual(["addQuestions", "addRound", "addTiebreak", "adjustedClose", "check", "notLoaded", "open"]);
  });

  it("come with the windows: before, a button's words are there; after, every text is — and the first ones are kept", async () => {
    const { createTranslator } = await fresh();
    expect(createTranslator("en")("ai.open")).toBe("Make a quiz with AI");
    await import("../src/screens/ai/texts.ts"); // what the windows' door imports first
    const t = createTranslator("en");
    expect(t("ai.intro")).toBe(enAi.ai.intro);
    expect(t("ai.open")).toBe("Make a quiz with AI");
    expect(t("library.title")).toBe(enFirst.library.title);
  });

  it("another language falls back to English for a text it lacks, the windows' texts included once they came", async () => {
    const { addEnglish, createTranslator, loadLanguage } = await fresh();
    await loadLanguage("bg");
    addEnglish(enAi);
    expect(createTranslator("bg")("ai.intro")).not.toBe("ai.intro");
  });
});
