// What every AI prompt says about handing the answer back (guide.ts, check-prompt.ts, tiebreak-prompt.ts): one
// ```json block with nothing around it, how quotes are written inside a text, and how a cut-off answer goes on (the
// "Hand it over" section, with the guide's line naming the creator's buttons) — plus the layout of the example JSON (one item a line: half the characters of the indented form, and an
// assistant that copies it answers shorter, so it is cut off less often).
import { QUIZ_LANGUAGES, type QuizLang } from "../languages.ts";
import { QUIZ_LANGUAGE_NAMES } from "./language-names.ts";

/** The heading every prompt hands over under; an answer never has it, so a copied prompt is told apart by it. */
export const HAND_OVER_HEADING = "## Hand it over";

/** How quotes are written inside a text: a plain double quote would end the JSON string. */
export const QUOTES_RULE = "Inside a text, quote with „…“, “…” or ‘…’, never with a plain \" (it would end the text).";

/** The word a person writes to have a cut-off answer go on, per language. */
const CONTINUE_WORDS: Readonly<Record<QuizLang, string>> = { en: "continue", bg: "продължи", de: "weiter" };

/** The other languages' words, „quoted“ in brackets after the English one; `""` with English alone. */
const OTHER_CONTINUE_WORDS = QUIZ_LANGUAGES.filter((lang) => lang !== "en").map((lang) => `„${CONTINUE_WORDS[lang]}“`).join(", ");

/** What the assistant does when its answer is cut off: the window joins the parts (the person pastes each). */
export const CONTINUE_RULE = `If you are cut off and the person writes "${CONTINUE_WORDS.en}"${OTHER_CONTINUE_WORDS === "" ? "" : ` (or ${OTHER_CONTINUE_WORDS})`}, go on in a new \`\`\`json block exactly where you stopped, even mid-word, without repeating anything.`;

/** What an answer is: a whole quiz, one round to add (with its tiebreak questions), questions to add. */
export type HandOverTarget = "quiz" | "round" | "questions";

/** The labels of the creator's buttons a prompt names, in one language. */
interface ButtonWords {
  readonly open: string;
  readonly paste: string;
  readonly quiz: string;
  readonly round: string;
  readonly questions: string;
  readonly check: string;
}

/** The words of the creator's buttons the hand-over line names, in the language the person reads. */
export const BUTTONS: Readonly<Record<QuizLang, ButtonWords>> = {
  en: { open: "Make a quiz with AI", paste: "Paste", quiz: "Make the quiz", round: "Add the round", questions: "Add the questions", check: "Show the results" },
  bg: { open: "Направи куиз с ИИ", paste: "Постави", quiz: "Направи куиза", round: "Добави рунда", questions: "Добави въпросите", check: "Покажи резултата" },
  de: { open: "Quiz mit KI erstellen", paste: "Einfügen", quiz: "Quiz erstellen", round: "Runde hinzufügen", questions: "Fragen hinzufügen", check: "Ergebnisse anzeigen" },
};

/** A text in English, then in every other language in brackets: `"Paste" (in Bulgarian: "Постави")`. */
function inEveryLanguage(text: (lang: QuizLang) => string): string {
  const others = QUIZ_LANGUAGES.filter((lang) => lang !== "en").map((lang) => `in ${QUIZ_LANGUAGE_NAMES[lang]}: ${text(lang)}`);
  return others.length === 0 ? text("en") : `${text("en")} (${others.join("; ")})`;
}

/** The line the guide's answer ends with: no window showed the person the way back, so it names the buttons in every language. */
function guideLine(): string {
  const open = inEveryLanguage((lang) => `"${BUTTONS[lang].open}"`);
  const take = inEveryLanguage((lang) => `"${BUTTONS[lang].paste}" and "${BUTTONS[lang].quiz}"`);
  return `After it, write only one short line in the person's language: press Copy on the block, go back to Quizmage, choose Quizzes, then ${open}, press ${take}. No summary, no other code block.`;
}

/**
 * "Hand it over": one code block that holds exactly what is pasted, nothing around it, and how a cut-off answer goes on.
 * @param target - what the answer is: a whole quiz, one round to add, questions to add
 * @param options - `guide`: the site's guide, whose answer ends with a line naming Quizmage's buttons
 */
export function handOverSection(target: HandOverTarget, options: { readonly guide?: boolean } = {}): readonly string[] {
  const shape = { quiz: "the WHOLE quiz as one object", round: "the new round and the tiebreak questions as one LIST: `[ { round }, { \"type\": \"tiebreak\", … } ]`", questions: "ALL the new questions as one object: `{ \"questions\": [ { question }, … ] }`" }[target];
  const around = options.guide === true ? `Write nothing before the block. ${guideLine()}` : "Write nothing before or after the block.";
  return [
    HAND_OVER_HEADING,
    `- Put ${shape} in ONE \`\`\`json code block, and nothing else in it: the person takes it with the block's Copy button.\n- ${around}\n- ${CONTINUE_RULE}\n- Do not invent fields, add ids or wrap the JSON in another object.`,
  ];
}

/** Whether a value is a JSON object (not a list, not null). */
function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One value laid out: a list of objects one item a line (indented by its depth), anything else on one line. */
function laidOut(value: unknown, indent: string): string {
  if (Array.isArray(value) && value.length > 0 && value.every(isObject)) {
    const inner = `${indent}  `;
    return `[\n${value.map((item) => `${inner}${laidOut(item, inner)}`).join(",\n")}\n${indent}]`;
  }
  if (isObject(value)) return `{ ${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${laidOut(item, indent)}`).join(", ")} }`;
  if (Array.isArray(value)) return `[${value.map((item) => laidOut(item, indent)).join(", ")}]`;
  return JSON.stringify(value);
}

/**
 * Returns a JSON value as a ```json block, every round and question on a line of its own.
 * @param value - plain JSON data (the draft example or a part of it)
 */
export function jsonBlock(value: unknown): string {
  return `\`\`\`json\n${laidOut(value, "")}\n\`\`\``;
}

/**
 * Whether a text is one of the prompts the creator copies (or the guide), not an assistant's answer: a person who
 * presses Paste before copying the answer still has the prompt on the clipboard, and its example must not become a quiz.
 * @param text - what was pasted or read from the clipboard
 */
export function isPromptText(text: string): boolean {
  return text.includes(`\n${HAND_OVER_HEADING}\n`);
}
