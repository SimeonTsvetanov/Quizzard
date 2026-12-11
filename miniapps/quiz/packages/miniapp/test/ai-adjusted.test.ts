// What "Make a quiz with AI" put right while reading the answer, said by what it was (screens/ai/adjusted.ts, audit
// 2026-12-11 B-11): never only "11 details were adjusted".
import type { DraftIssue } from "@simeonts/quizzard-quiz-core/draft";
import { beforeAll, describe, expect, it } from "vitest";
import { adjustedCounts, adjustedText } from "../src/screens/ai/adjusted.ts";
import { createTranslator, loadLanguage } from "../src/i18n/translate.ts";

const fixed = (code: DraftIssue["code"], path: string): DraftIssue => ({ level: "fixed", code, path, values: {} });

const ISSUES: readonly DraftIssue[] = [
  fixed("text-too-long", "name"),
  ...[0, 1, 2].map((n) => fixed("text-too-long", `rounds[0].questions[${String(n)}].q`)),
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => fixed("number-out-of-range", `rounds[${String(n)}].seconds`)),
];

describe("what the AI import adjusted", () => {
  beforeAll(async () => {
    await loadLanguage("bg");
    await loadLanguage("de");
  });

  it("counts the changes by what they are, the quiz's own name apart", () => {
    expect(adjustedCounts(ISSUES)).toEqual([{ group: "quizName", count: 1 }, { group: "texts", count: 3 }, { group: "numbers", count: 8 }]);
    expect(adjustedCounts([fixed("question-no-text", "rounds[0]")])).toEqual([{ group: "other", count: 1 }]);
  });

  it("says how many and which, in each language", () => {
    expect(adjustedText(createTranslator("en"), ISSUES)).toBe("12 details were adjusted to fit Quizmage's limits: the quiz's name shortened, 3 texts shortened, 8 numbers set within their limits.");
    expect(adjustedText(createTranslator("en"), [fixed("name-missing", "rounds[0].name")])).toBe("1 detail was adjusted to fit Quizmage's limits: 1 missing name filled in.");
    expect(adjustedText(createTranslator("bg"), ISSUES)).toContain("името на куиза е съкратено, 3 текста са съкратени, 8 числа");
    expect(adjustedText(createTranslator("de"), ISSUES)).toContain("der Name des Quiz gekürzt, 3 Texte gekürzt, 8 Zahlen");
  });

  it("says nothing when nothing was adjusted", () => {
    expect(adjustedText(createTranslator("en"), [])).toBe("");
  });
});
