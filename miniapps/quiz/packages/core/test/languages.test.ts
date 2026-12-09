// The quiz languages (src/languages.ts, src/draft/language-names.ts): one list, a code read back as one of it (English
// for anything else), the names and the "or" list the prompts name the languages with.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { QUIZ_LANGUAGE_NAMES, QUIZ_LANGUAGE_OWN_NAMES, orList } from "../src/draft/language-names.ts";
import { QUIZ_LANGUAGES, isQuizLang, quizLang } from "../src/languages.ts";

describe("quizLang", () => {
  it("keeps a listed code and reads anything else as English", () => {
    expect(quizLang("bg")).toBe("bg");
    expect(quizLang("en")).toBe("en");
    expect(quizLang("de")).toBe("de");
    expect(quizLang("fr")).toBe("en");
    expect(quizLang("BG")).toBe("en");
    expect(quizLang("")).toBe("en");
    expect(quizLang("toString")).toBe("en");
  });

  it("never throws and always gives a listed language; a listed code stays itself", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.constantFrom(...QUIZ_LANGUAGES)), (code) => {
        const lang = quizLang(code);
        expect(QUIZ_LANGUAGES).toContain(lang);
        expect(lang === code || (!isQuizLang(code) && lang === "en")).toBe(true);
      }),
    );
  });

  it("isQuizLang refuses what is not a listed code", () => {
    for (const value of [null, undefined, 1, {}, ["en"], "EN", " bg"]) expect(isQuizLang(value)).toBe(false);
  });
});

describe("the names", () => {
  it("every language has its English name and its own name", () => {
    for (const lang of QUIZ_LANGUAGES) {
      expect(QUIZ_LANGUAGE_NAMES[lang]).not.toBe("");
      expect(QUIZ_LANGUAGE_OWN_NAMES[lang]).not.toBe("");
    }
    expect(QUIZ_LANGUAGE_OWN_NAMES.bg).toBe("Български");
    expect(QUIZ_LANGUAGE_OWN_NAMES.de).toBe("Deutsch");
    expect(QUIZ_LANGUAGE_NAMES.de).toBe("German");
  });
});

describe("orList", () => {
  it("joins with commas and a last 'or'", () => {
    expect(orList([])).toBe("");
    expect(orList(["a"])).toBe("a");
    expect(orList(["a", "b"])).toBe("a or b");
    expect(orList(["a", "b", "c"])).toBe("a, b or c");
  });
});
