// What every AI prompt says about handing the answer back (guide.ts, check-prompt.ts, tiebreak-prompt.ts): one
// ```json block with nothing around it, how quotes are written inside a text, and how a cut-off answer goes on (the
// "Hand it over" section, with the guide's line naming the creator's buttons) — plus the layout of the example JSON (one item a line: half the characters of the indented form, and an
// assistant that copies it answers shorter, so it is cut off less often).

/** The heading every prompt hands over under; an answer never has it, so a copied prompt is told apart by it. */
export const HAND_OVER_HEADING = "## Hand it over";

/** How quotes are written inside a text: a plain double quote would end the JSON string. */
export const QUOTES_RULE = "Inside a text, quote with „…“, “…” or ‘…’, never with a plain \" (it would end the text).";

/** What the assistant does when its answer is cut off: the window joins the parts (the person pastes each). */
export const CONTINUE_RULE = "If you are cut off and the person writes \"continue\" (or „продължи“), go on in a new ```json block exactly where you stopped, even mid-word, without repeating anything.";

/** What an answer is: a whole quiz, rounds to add, questions to add. */
export type HandOverTarget = "quiz" | "rounds" | "questions";

/** The words of the creator's buttons the hand-over line names, in the language the person reads. */
export const BUTTONS = {
  en: { open: "Make a quiz with AI", paste: "Paste", quiz: "Make the quiz", rounds: "Add the rounds", questions: "Add the questions", check: "Show the results" },
  bg: { open: "Направи куиз с ИИ", paste: "Постави", quiz: "Направи куиза", rounds: "Добави рундовете", questions: "Добави въпросите", check: "Покажи резултата" },
} as const;

/** The phrase the creator's message about problems starts with, in both languages. */
const PROBLEMS_HEAD = "\"Quizzard could not take the quiz\" (\"Quizzard не можа да приеме куиза\")";

/** The line the guide's answer ends with: no window showed the person the way back, so it names the buttons in both languages. */
function guideLine(): string {
  const words = (lang: "en" | "bg"): string => `"${BUTTONS[lang].paste}" and "${BUTTONS[lang].quiz}"`;
  return `After it, write only one short line in the person's language: press Copy on the block, go back to Quizzard, choose Quizzes, then "${BUTTONS.en.open}" (in Bulgarian: "${BUTTONS.bg.open}"), press ${words("en")} (in Bulgarian: ${words("bg")}). No summary, no other code block.`;
}

/**
 * "Hand it over": one code block that holds exactly what is pasted, nothing around it, and how a cut-off answer goes on.
 * @param target - what the answer is: a whole quiz, rounds to add, questions to add
 * @param options - `guide`: the site's guide, whose answer ends with a line naming Quizzard's buttons
 */
export function handOverSection(target: HandOverTarget, options: { readonly guide?: boolean } = {}): readonly string[] {
  const shape = { quiz: "the WHOLE quiz as one object", rounds: "ALL the new rounds as one LIST: `[ { round }, { round } ]`", questions: "ALL the new questions as one object: `{ \"questions\": [ { question }, … ] }`" }[target];
  const around = options.guide === true ? `Write nothing before the block. ${guideLine()}` : "Write nothing before or after the block.";
  return [
    HAND_OVER_HEADING,
    `- Put ${shape} in ONE \`\`\`json code block, and nothing else in it: chat apps show a Copy button on a code block, and that is how the person takes it.\n- ${around}\n- ${CONTINUE_RULE}\n- If the person sends a message that starts with ${PROBLEMS_HEAD}, fix exactly what it lists and send ALL of it again, not only the changed part.\n- Do not invent fields, add ids or wrap the JSON in another object.`,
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
