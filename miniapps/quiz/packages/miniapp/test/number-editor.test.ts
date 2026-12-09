// @vitest-environment jsdom
// The number answer's editor (TIEBREAK-PLAN §2): read in the UI language with "Read as …", the error
// only on leaving the field, more than three decimals rounded on leaving, the unit cut to 20.
import { type Answer, sequentialIds } from "@simeonts/quizzard-quiz-core";
import { beforeAll, describe, expect, it } from "vitest";
import { numberAnswerUi } from "../src/answers-ui/number.ts";
import type { Lang } from "../src/contract.ts";
import { createTranslator, loadLanguage } from "../src/i18n/translate.ts";

function editor(answer: Answer, lang: Lang): { element: HTMLElement; changes: Answer[]; field: HTMLInputElement; unit: HTMLInputElement } {
  const changes: Answer[] = [];
  const element = numberAnswerUi.parts?.editor({ answer, t: createTranslator(lang), lang, ids: sequentialIds("a"), change: (next) => { changes.push(next); } });
  if (!element) throw new Error("no editor");
  document.body.replaceChildren(element);
  const field = element.querySelector<HTMLInputElement>("[data-number-answer]");
  const unit = element.querySelector<HTMLInputElement>("[data-number-unit]");
  if (!field || !unit) throw new Error("no fields");
  return { element, changes, field, unit };
}

function type(field: HTMLInputElement, text: string): void {
  field.value = text;
  field.dispatchEvent(new Event("input"));
}

const readLine = (element: HTMLElement): HTMLElement | null => element.querySelector("[data-number-read]");
const problem = (element: HTMLElement): HTMLElement | null => element.querySelector("[data-number-error]");

describe("the number answer's editor", () => {
  beforeAll(async () => {
    await Promise.all([loadLanguage("bg"), loadLanguage("de")]);
  });

  it("shows the stored number in the UI language's way, with its unit and the read line", () => {
    const { element, field, unit } = editor({ type: "number", value: 8848.86, unit: "m" }, "bg");
    expect(field.value).toBe("8848,86");
    expect(field.inputMode).toBe("decimal");
    expect(unit.value).toBe("m");
    expect(readLine(element)?.textContent).toBe("Прочетено: 8848,86");
    expect(problem(element)?.hidden).toBe(true);
  });

  it("reads a Bulgarian decimal comma and an English group comma", () => {
    const bg = editor({ type: "number" }, "bg");
    expect(readLine(bg.element)?.hidden).toBe(true);
    type(bg.field, "8849,86");
    expect(bg.changes.at(-1)).toEqual({ type: "number", value: 8849.86 });
    expect(readLine(bg.element)?.textContent).toBe("Прочетено: 8849,86");
    const en = editor({ type: "number" }, "en");
    type(en.field, "8,849");
    expect(en.changes.at(-1)).toEqual({ type: "number", value: 8849 });
    expect(readLine(en.element)?.textContent).toBe("Read as 8849");
    type(en.field, "12,345");
    expect(readLine(en.element)?.textContent).toBe("Read as 12,345");
  });

  it("reads German: a decimal comma, a dot only groups by three, and an English decimal is refused", () => {
    const de = editor({ type: "number", value: 8848.86 }, "de");
    expect(de.field.value).toBe("8848,86");
    expect(readLine(de.element)?.textContent).toBe("Gelesen als 8848,86");
    type(de.field, "1.000,5");
    expect(de.changes.at(-1)).toEqual({ type: "number", value: 1000.5 });
    type(de.field, "12.345");
    expect(readLine(de.element)?.textContent).toBe("Gelesen als 12.345");
    type(de.field, "8848.86");
    expect(de.changes.at(-1)).toEqual({ type: "number" });
    de.field.dispatchEvent(new Event("blur"));
    expect(problem(de.element)?.textContent).toBe("Gib eine Zahl ein, z. B. 1969 oder 8848,86");
  });

  it("keeps a wrong text as typed while focused and says so only on leaving; the answer is unfinished meanwhile", () => {
    const { element, changes, field } = editor({ type: "number", value: 5 }, "en");
    type(field, "1,5");
    expect(changes.at(-1)).toEqual({ type: "number" });
    expect(problem(element)?.hidden).toBe(true);
    expect(readLine(element)?.hidden).toBe(true);
    field.dispatchEvent(new Event("blur"));
    expect(field.value).toBe("1,5");
    expect(problem(element)?.hidden).toBe(false);
    expect(problem(element)?.textContent).toBe("Type a number, like 1969 or 8848.86");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    type(field, "15");
    field.dispatchEvent(new Event("blur"));
    expect(problem(element)?.hidden).toBe(true);
    expect(field.hasAttribute("aria-invalid")).toBe(false);
  });

  it("rounds more than three decimals on leaving, and the read line shows the stored number", () => {
    const { element, changes, field } = editor({ type: "number" }, "en");
    type(field, "3.14159");
    expect(field.value).toBe("3.14159");
    expect(changes.at(-1)).toEqual({ type: "number", value: 3.142 });
    expect(readLine(element)?.textContent).toBe("Read as 3.142");
    field.dispatchEvent(new Event("blur"));
    expect(field.value).toBe("3.142");
  });

  it("an empty field clears the number; the unit is kept apart and cut to 20 characters", () => {
    const { changes, field, unit } = editor({ type: "number", value: 1989, unit: "AD" }, "en");
    type(field, "");
    expect(changes.at(-1)).toEqual({ type: "number", unit: "AD" });
    type(unit, "x".repeat(30));
    expect(changes.at(-1)).toEqual({ type: "number", unit: "x".repeat(20) });
  });
});
