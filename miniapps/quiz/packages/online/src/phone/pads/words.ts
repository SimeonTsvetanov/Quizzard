// An answer as words on the phone (SPEC O3, O4; mock-ups P4f, P5, P5b, P6a–P6c): what a pad's field, the save line, the
// final screen and the reveal write for a team's answer — the options' own texts, "True" / "False", a number with its
// unit, a Golden pyramid's answers in one line — and a question's points. Pure apart from the texts it is handed.
import type { Given, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import type { Say } from "../views/frame.ts";

/** How a list's answers are put in one line ("Хелий, Неон", as the mock-ups write them). */
const LIST_JOIN = ", ";

/**
 * Returns a list's answers in one line, the empty ones left out.
 * @param items - the answers, one per answer asked for
 */
export function listLine(items: readonly string[]): string {
  return items.map((item) => item.trim()).filter((item) => item !== "").join(LIST_JOIN);
}

/** The picked options' texts, as the question showed them (their ids when the question is not known). */
function pickedText(picked: readonly string[], question: PhoneQuestion | null): string {
  return picked.map((id) => question?.options?.find((option) => option.id === id)?.text ?? id).join(LIST_JOIN);
}

/**
 * Returns a team's answer as words; "No answer" for none (or an answer with nothing in it).
 * @param given - the answer, `null` = none
 * @param question - its question, for the options' texts and a number's unit (`null` when the phone was not shown it)
 * @param say - the page's words
 */
export function givenWords(given: Given | null, question: PhoneQuestion | null, say: Say): string {
  const words = typedWords(given, question, say);
  return words === "" ? say("answer.none") : words;
}

/** The words of an answer, "" when it holds none. */
function typedWords(given: Given | null, question: PhoneQuestion | null, say: Say): string {
  if (given === null) return "";
  switch (given.type) {
    case "choice":
      return pickedText(given.picked, question);
    case "trueFalse":
      return say(given.value ? "pad.true" : "pad.false");
    case "open":
      return given.text.trim();
    case "number": {
      const text = given.text.trim();
      const unit = question?.unit ?? "";
      return text === "" || unit === "" ? text : `${text} ${unit}`;
    }
    case "digit":
      return String(given.digit);
    case "list":
      return listLine(given.items);
  }
}

/**
 * Returns what a written pad's field holds for an answer: its text as typed, "" for none.
 * @param given - the answer the pad shows
 */
export function fieldText(given: Given | null): string {
  return given?.type === "open" || given?.type === "number" ? given.text : "";
}

/**
 * Returns a question's points as the reveal writes them: "+1", "0", "−1", "+0.5" in the page's language.
 * @param points - the points
 * @param lang - the page's language
 */
export function pointsWords(points: number, lang: string): string {
  return new Intl.NumberFormat(lang, { signDisplay: "exceptZero", maximumFractionDigits: 2 }).format(points);
}
