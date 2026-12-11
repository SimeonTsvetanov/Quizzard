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

  it("counts the changes by what they are, the quiz's own name apart, times apart from other numbers", () => {
    expect(adjustedCounts(ISSUES)).toEqual([{ group: "quizName", count: 1 }, { group: "times", count: 8 }, { group: "texts", count: 3 }]);
    expect(adjustedCounts([fixed("question-no-text", "rounds[0]")])).toEqual([{ group: "other", count: 1 }]);
    expect(adjustedCounts([fixed("number-out-of-range", "teams"), fixed("number-out-of-range", "rounds[0].questions[1].points")])).toEqual([{ group: "points", count: 1 }, { group: "numbers", count: 1 }]);
  });

  it("says how many and which, in each language", () => {
    expect(adjustedText(createTranslator("en"), ISSUES)).toBe("12 details were adjusted to fit Quizmage's limits: the quiz's name shortened, 8 times set within 5 to 600 seconds, 3 texts shortened.");
    expect(adjustedText(createTranslator("en"), [fixed("name-missing", "rounds[0].name")])).toBe("1 detail was adjusted to fit Quizmage's limits: 1 missing name filled in.");
    expect(adjustedText(createTranslator("bg"), ISSUES)).toContain("името на куиза е съкратено, 8 времена са вкарани между 5 и 600 секунди, 3 текста са съкратени");
    expect(adjustedText(createTranslator("de"), ISSUES)).toContain("der Name des Quiz gekürzt, 8 Zeiten auf 5 bis 600 Sekunden gesetzt, 3 Texte gekürzt");
  });

  it("says a tiebreak question that was left out, once per question, before anything else (audit 2026-12-11, A-06)", () => {
    // A tiebreak question without a number and without a text: two notes, one question left out; another moved round's.
    const dropped = [fixed("question-no-text", "tiebreak[3].q"), fixed("answer-missing", "tiebreak[3].a"), fixed("number-invalid", "rounds[4].questions[0].number"), fixed("field-ignored", "tiebreak[1].points")];
    expect(adjustedCounts(dropped)).toEqual([{ group: "tiebreakLeftOut", count: 2 }, { group: "ignored", count: 1 }]);
    expect(adjustedText(createTranslator("en"), [fixed("answer-missing", "tiebreak[4].a"), fixed("number-out-of-range", "rounds[0].seconds"), fixed("number-out-of-range", "rounds[1].seconds")]))
      .toBe("3 details were adjusted to fit Quizmage's limits: 1 tiebreak question left out because it had no answer or no text, 2 times set within 5 to 600 seconds.");
    expect(adjustedText(createTranslator("bg"), dropped)).toContain("2 въпроса за дузпи са пропуснати");
    expect(adjustedText(createTranslator("de"), dropped)).toContain("2 Stichfragen weggelassen");
  });

  it("says nothing when nothing was adjusted", () => {
    expect(adjustedText(createTranslator("en"), [])).toBe("");
  });
});
