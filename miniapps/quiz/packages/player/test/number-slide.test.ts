// @vitest-environment jsdom
// Answer type `number` on the slide (TIEBREAK-PLAN §1.1): a line to write on, then the number in the
// game language's format with its unit; the host's answer line says the same.
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import tiebreak from "../../core/test/fixtures/v1/tiebreak.quiz.json" with { type: "json" };
import { createEnv, stageLabels } from "../src/env.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import { answerSlides } from "../src/render/answers/index.ts";
import { numberAnswerSlide } from "../src/render/answers/number.ts";
import type { SlideView } from "../src/render/registry.ts";
import { renderSlide } from "../src/render/slide.ts";

function view(lang: "en" | "bg" | "de", reveal: boolean): SlideView {
  return { reveal, labels: stageLabels(createTranslator(lang), lang) };
}

function slide(answer: { type: string; [field: string]: unknown }, slideView: SlideView): HTMLElement {
  const part = numberAnswerSlide.parts?.slide(answer, slideView);
  if (!part) throw new Error("no part");
  return part;
}

describe("the number answer on the slide", () => {
  it("is registered with the slide's answer types", () => {
    expect(answerSlides.map((entry) => entry.id)).toContain("number");
  });

  it("shows a line to write on before the reveal, and nothing of the answer", () => {
    const part = slide({ type: "number", value: 8849, unit: "m" }, view("en", false));
    expect(part.querySelector(".quiz-slide-line")).not.toBeNull();
    expect(part.textContent).toBe("");
  });

  it("reveals the number in the game language's format with its unit", () => {
    expect(slide({ type: "number", value: 8848.86, unit: "m" }, view("en", true)).querySelector(".quiz-slide-right")?.textContent).toBe("8848.86 m");
    expect(slide({ type: "number", value: 8848.86, unit: "m" }, view("bg", true)).querySelector(".quiz-slide-right")?.textContent).toBe("8848,86 m");
    expect(numberAnswerSlide.text({ type: "number", value: 1989 }, view("en", true).labels)).toBe("1989");
    expect(numberAnswerSlide.text({ type: "number", value: 12345 }, view("en", true).labels)).toBe("12,345");
    expect(slide({ type: "number", value: 8848.86, unit: "m" }, view("de", true)).querySelector(".quiz-slide-right")?.textContent).toBe("8848,86 m");
    expect(numberAnswerSlide.text({ type: "number", value: 1989 }, view("de", true).labels)).toBe("1989");
    expect(numberAnswerSlide.text({ type: "number", value: 12345.5 }, view("de", true).labels)).toBe("12.345,5");
  });

  it("an answer without its number reveals the 'no answer' word", () => {
    const labels = view("en", true).labels;
    expect(slide({ type: "number" }, view("en", true)).querySelector(".quiz-slide-right")?.textContent).toBe(labels.emptyAnswer);
  });
});

describe("a tiebreak question's slide (TIEBREAK-PLAN §5.3)", () => {
  const file = tiebreak as unknown as QuizFile;
  const env = createEnv({ file, dispatch: () => undefined });
  const round = file.quiz.rounds.at(-1);
  const question = round?.questions[0];
  if (!round || !question) throw new Error("fixture");
  const draw = (apart: boolean): HTMLElement => renderSlide({ question, round, number: 1, reveal: false, ui: env.parts, labels: env.labels, ...(apart ? { apart: true as const } : {}) });

  it("says no points when it is apart; a slide that is not keeps its points chip", () => {
    expect(draw(true).querySelector("[data-slide-points]")).toBeNull();
    expect(draw(true).querySelector("[data-slide-time]")).not.toBeNull();
    expect(draw(false).querySelector("[data-slide-points]")).not.toBeNull();
  });
});
