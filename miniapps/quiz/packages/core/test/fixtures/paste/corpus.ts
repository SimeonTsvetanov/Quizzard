// The paste corpus: what people really paste into "The assistant's answer" (research run 2026-12-05, 30 pastes,
// widened here). Each case is a whole paste and what it must read as: the quiz, or why it is refused. Cases
// marked `before: "pass"` already read before the joining of parts (0.48.1) and must never regress.
import { QUIZ_BG, QUIZ_DE, QUIZ_EN } from "./quizzes.ts";
import { after, asciiOnly, dedent, htmlSource, lineStart, linesAbove, mapPrompts, mapTexts, markdownEscaped, pretty, pythonRepr, requote, trailingCommas } from "./texts.ts";

/** What a paste must read as. */
export type Expected = { readonly draft: unknown } | { readonly reason: "cut"; readonly parts: number } | { readonly reason: "broken" | "no-json" | "empty" };

/** One paste of the corpus. */
export interface PasteCase {
  readonly id: string;
  /** How the paste came about. */
  readonly what: string;
  readonly text: string;
  readonly expected: Expected;
}

const BG = pretty(QUIZ_BG);
const EN = pretty(QUIZ_EN);
const DE = pretty(QUIZ_DE);
const bg = { draft: QUIZ_BG };
const en = { draft: QUIZ_EN };
const de = { draft: QUIZ_DE };

/** How the assistants hand over a block: a line before, the fence, the line the instructions ask for after. */
const message = (json: string, before = "Ето вашия куиз:", lang = "json"): string => `${before}\n\n\`\`\`${lang}\n${json}\n\`\`\`\n\nНатиснете Copy върху блока, върнете се в Quizzard и натиснете „Постави“, после „Направи куиза“.`;

// Where answers are cut: in the middle of a text of round 3, and in the middle of a text of round 4.
const CUT = after(BG, "\"q\": \"Коя г");
const CUT_LATER = after(BG, "\"q\": \"Кой е първият бъл");
const HEAD = BG.slice(0, CUT);
const REST = BG.slice(CUT);

/** The rest of the quiz as the next message's block, starting `lines` lines above the cut, at column 0. */
const repeated = (lines: number): string => dedent(BG.slice(linesAbove(BG, CUT, lines)));

/** The quiz split as the instructions ask for a long answer: the quiz with rounds 1–2, a list of rounds 3–4, the tiebreak. */
const SPLIT = [
  { label: "Част 1 от 3", json: pretty({ ...QUIZ_BG, rounds: QUIZ_BG.rounds.slice(0, 2), tiebreak: undefined }) },
  { label: "Част 2 от 3", json: pretty(QUIZ_BG.rounds.slice(2)) },
  { label: "Част 3 от 3", json: pretty({ tiebreak: QUIZ_BG.tiebreak }) },
];
const splitMessage = SPLIT.map((part) => `${part.label}\n\`\`\`json\n${part.json}\n\`\`\``).join("\n\n");

/** Cases that read before the joining of parts — kept so they never regress. */
const PASSING: readonly PasteCase[] = [
  { id: "whole-message", what: "the whole message: a line, the json fence, the closing line", text: message(BG), expected: bg },
  { id: "json-only", what: "the block's Copy button: JSON only", text: BG, expected: bg },
  { id: "fence-no-language", what: "a fence with no language", text: message(BG, "Ето:", ""), expected: bg },
  { id: "sources-after", what: "a list of sources after the block", text: `${message(BG)}\n\nИзточници:\n[1] https://bg.wikipedia.org/wiki/Под_игото\n[2] https://bg.wikipedia.org/wiki/Мусала`, expected: bg },
  { id: "curly-json-quotes", what: "“ ” as the JSON's quotes (a phone's smart punctuation)", text: requote(EN, "“", "”"), expected: en },
  { id: "trailing-commas", what: "a comma before every closing bracket", text: trailingCommas(BG), expected: bg },
  { id: "crlf", what: "Windows line ends", text: message(BG).replace(/\n/g, "\r\n"), expected: bg },
  { id: "nbsp-indent", what: "no-break spaces as indentation", text: BG.replace(/^ +/gm, (spaces) => "\u00A0".repeat(spaces.length)), expected: bg },
  { id: "bom", what: "a byte order mark first", text: `\uFEFF${BG}`, expected: bg },
  { id: "zero-width-around", what: "zero-width spaces around the block", text: `Ето:\u200B\n\`\`\`json\n\u200B${BG}\u200B\n\`\`\`\u200B`, expected: bg },
  { id: "prompt-split", what: "the instructions' own split: the quiz, a list of rounds, the tiebreak", text: splitMessage, expected: bg },
  { id: "u-escaped", what: "Cyrillic written as \\u escapes", text: asciiOnly(BG), expected: bg },
  { id: "refused-above-fixed", what: "an earlier, refused quiz above the fixed one", text: `${message(pretty({ ...QUIZ_BG, name: "Стар куиз", rounds: QUIZ_BG.rounds.slice(0, 2) }))}\n\nРазбира се, ето поправената версия:\n\n${message(BG)}`, expected: bg },
  { id: "english-message", what: "an English answer with prose around it", text: `Here's your quiz!\n\n\`\`\`json\n${EN}\n\`\`\`\n\nPress Copy on the block, go back to Quizzard, press "Paste", then "Make the quiz".`, expected: en },
  { id: "continued-glued", what: "two parts pasted by hand with nothing between them, the second resuming exactly", text: `${HEAD}${REST}`, expected: bg },
  { id: "continued-at-line-end", what: "cut between two lines; the next part pasted with Paste resumes there", text: `${BG.slice(0, lineStart(BG, CUT))}\n\n${BG.slice(lineStart(BG, CUT))}`, expected: bg },
  { id: "bg-low-high-quotes", what: "„ “ as the JSON's quotes (Bulgarian autocorrect)", text: requote(BG, "„", "“"), expected: bg },
];

/** Answers cut by the assistant's length limit and continued after the person wrote "continue". */
const CONTINUED: readonly PasteCase[] = [
  { id: "continued-exact", what: "part 2 resumes exactly in the middle of a text; pasted with Paste", text: `${HEAD}\n\n${REST}`, expected: bg },
  { id: "continued-repeat-line", what: "part 2 starts again from the cut line", text: `${HEAD}\n\n${repeated(0)}`, expected: bg },
  { id: "continued-repeat-lines", what: "part 2 repeats the last three lines", text: `${HEAD}\n\n${repeated(3)}`, expected: bg },
  { id: "continued-repeat-round", what: "part 2 starts again from the cut round's first line", text: `${HEAD}\n\n${dedent(BG.slice(linesAbove(BG, after(BG, "\"name\": \"Музика и кино\""), 2)))}`, expected: bg },
  { id: "continued-restart", what: "part 2 is the whole quiz again", text: `${HEAD}\n\n${BG}`, expected: bg },
  { id: "continued-two-blocks", what: "both messages in one paste: the cut block never closed, the person's “продължи”, the next block", text: `Ето вашия куиз:\n\n\`\`\`json\n${HEAD}\n\nпродължи\n\nЕто продължението:\n\n\`\`\`json\n${REST}\n\`\`\`\n\nНатиснете Copy върху блока.`, expected: bg },
  { id: "continued-two-blocks-closed", what: "both messages: the app closed the cut block; part 2 repeats the line", text: `${message(HEAD)}\n\nпродължи\n\n${message(repeated(0), "Продължавам оттам, където спрях:")}`, expected: bg },
  { id: "continued-two-pastes", what: "two whole messages pasted one after the other with Paste", text: `Ето вашия куиз:\n\n\`\`\`json\n${HEAD}\n\n${message(REST, "Продължение:")}`, expected: bg },
  { id: "continued-three-parts", what: "three parts: cut in round 3, cut again in round 4", text: `${HEAD}\n\n${BG.slice(CUT, CUT_LATER)}\n\n${BG.slice(CUT_LATER)}`, expected: bg },
  { id: "continued-restart-cut-again", what: "part 2 restarts the quiz and is cut too; part 3 resumes it", text: `${HEAD}\n\n${BG.slice(0, CUT_LATER)}\n\n${BG.slice(CUT_LATER)}`, expected: bg },
  { id: "continued-english", what: "an English answer cut in round 2; “Here's the rest” repeats the line", text: (() => { const cut = after(EN, "\"q\": \"Which planet"); return `Here's your quiz:\n\n\`\`\`json\n${EN.slice(0, cut)}\n\`\`\`\n\ncontinue\n\nHere's the rest of the quiz:\n\n\`\`\`json\n${dedent(EN.slice(lineStart(EN, cut)))}\n\`\`\``; })(), expected: en },
];

/** Answers that stop in the middle: the person must ask for the rest. */
const CUT_OFF: readonly PasteCase[] = [
  { id: "cut-json", what: "the block's Copy of a cut answer", text: HEAD, expected: { reason: "cut", parts: 1 } },
  { id: "cut-open-fence", what: "the whole cut message: the fence never closes", text: `Ето вашия куиз:\n\n\`\`\`json\n${HEAD}`, expected: { reason: "cut", parts: 1 } },
  { id: "cut-closed-fence", what: "the whole cut message: the app closed the fence", text: message(HEAD), expected: { reason: "cut", parts: 1 } },
  { id: "cut-twice", what: "part 2 pasted, and it is cut too", text: `${HEAD}\n\n${BG.slice(CUT, CUT_LATER)}`, expected: { reason: "cut", parts: 2 } },
  { id: "cut-last-part", what: "the instructions' split, the tiebreak part cut", text: splitMessage.slice(0, after(splitMessage, "Колко метра")), expected: { reason: "cut", parts: 1 } },
];

/** Marks and slips around and inside the JSON. */
const SLIPS: readonly PasteCase[] = [
  { id: "cite-numbers", what: "[1]-style source marks after values (search answers)", text: `${BG.replace(/("a": "[^"\n]*")(,?)$/gm, (_line, value: string, comma: string) => `${value} [${String(value.length % 3 + 1)}]${comma}`)}\n\nSources:\n[1] https://bg.wikipedia.org\n[2] https://www.britannica.com\n[3] https://www.bnr.bg`, expected: bg },
  { id: "cite-gemini-inside", what: "[cite_start] and [cite: n] inside the texts", text: message(pretty(mapPrompts(QUIZ_BG, (text) => `[cite_start]${text} [cite: 1, 4]`))), expected: bg },
  { id: "cite-gemini-outside", what: "[cite_start] before the keys", text: BG.replace(/^(\s*)"q":/gm, "$1[cite_start]\"q\":"), expected: bg },
  { id: "cite-chatgpt", what: "【4†source】 marks at the end of answers", text: pretty(mapTexts(QUIZ_BG, (text) => (text === "Мусала" ? "Мусала【4†source】" : text))), expected: bg },
  { id: "inner-quotes-bg", what: "plain \" around a title inside a Bulgarian text, no backslash", text: pretty(mapTexts(QUIZ_BG, (text) => text.replace(/[„“]/g, '"'))).replace(/\\"/g, '"'), expected: { draft: mapTexts(QUIZ_BG, (text) => text.replace(/[„“]/g, '"')) } },
  { id: "inner-quotes-en", what: "plain \" inside an English text, no backslash", text: EN.replace(/\\"/g, '"'), expected: en },
  { id: "invisible-between", what: "zero-width spaces, word joiners and no-break spaces between the tokens", text: BG.replace(/": /g, '":\u200B\u00A0').replace(/,\n/g, "\u2060,\u200B\n").replace(/^ {2}/gm, "\u200B  "), expected: bg },
  { id: "comments", what: "// and /* */ comments", text: `// Куиз за петък вечер\n${BG.replace(/^( *)"name": ("[^"\n]+"),$/gm, "$1/* рунд */ \"name\": $2, // $2").replace(/"tiebreak": \[/, "\"tiebreak\": [ // 5 въпроса за дузпи")}`, expected: bg },
  { id: "markdown-escaped", what: "Copy as Markdown: \\[ \\] \\_ \\* escaped", text: markdownEscaped(EN), expected: en },
  { id: "single-quoted", what: "Python-style single quotes, True/False", text: pythonRepr(QUIZ_EN), expected: en },
  { id: "single-quoted-bg", what: "single quotes with \\' inside a Bulgarian text", text: requote(BG, "'", "'", true), expected: bg },
  { id: "guillemets", what: "« » as the JSON's quotes", text: requote(BG, "«", "»"), expected: bg },
  { id: "single-curly", what: "‘ ’ as the JSON's quotes", text: requote(EN, "‘", "’"), expected: en },
  { id: "html-source", what: "the page's HTML: <pre><code> and &quot;", text: htmlSource(BG), expected: bg },
];

/** Pastes that must still be refused, each with the reason the person is told. */
const REFUSED: readonly PasteCase[] = [
  { id: "empty", what: "nothing but spaces", text: " \n\u00A0 ", expected: { reason: "empty" } },
  { id: "refusal", what: "the assistant's refusal, no JSON", text: "Съжалявам, но не мога да създам този куиз. Мога ли да помогна с нещо друго?", expected: { reason: "no-json" } },
  { id: "invalid", what: "a quiz with a missing comma between two values", text: BG.replace('"Иван Вазов"\n', '"Иван Вазов"\n"explanation": "x"\n'), expected: { reason: "broken" } },
  { id: "misfit", what: "a cut quiz, then whole rounds 3–4 sent again as a list (nothing joins on)", text: `${HEAD}\n\n${pretty(QUIZ_BG.rounds.slice(2))}`, expected: { reason: "broken" } },
];

/** German answers (quiz language "de" since 0.58.0, code review 2026-12-09): the same shapes in German words. */
const GERMAN: readonly PasteCase[] = [
  { id: "german-message", what: "a German answer: „Hier ist dein Quiz:“ before the block, the closing line after, „…“ inside the texts", text: `Hier ist dein Quiz:\n\n\`\`\`json\n${DE}\n\`\`\`\n\nTippe im Block auf „Kopieren“, geh zurück zu Quizmage, tippe auf „Einfügen“ und dann auf „Quiz erstellen“.`, expected: de },
  { id: "german-low-high-quotes", what: "„ “ as the JSON's quotes (German autocorrect), with „…“ inside the texts too", text: requote(DE, "„", "“"), expected: de },
  {
    id: "continued-german",
    what: "a German answer cut in round 2; after the person's “weiter” the rest repeats the cut line",
    text: (() => {
      const cut = after(DE, "\"q\": \"Welcher Planet");
      return `Hier ist dein Quiz:\n\n\`\`\`json\n${DE.slice(0, cut)}\n\`\`\`\n\nweiter\n\nHier ist der Rest des Quiz:\n\n\`\`\`json\n${dedent(DE.slice(lineStart(DE, cut)))}\n\`\`\``;
    })(),
    expected: de,
  },
];

/** Every case of the corpus. */
export const PASTE_CORPUS: readonly PasteCase[] = [...PASSING, ...CONTINUED, ...CUT_OFF, ...SLIPS, ...REFUSED, ...GERMAN];
