// The marking probe's cases (e2e build only: app/test/probe/marking.html; online PLAN ON-07a): the questions of the
// screens on paper (H4a, H5a–H5c — the same answers, teams and marks), every tapped answer type, case and spacing
// variants with "no answer", thirteen teams (the most) in one row, 300-character answers. Plain data in en, bg and de.
import type { Answer, Given, Question } from "@simeonts/quizzard-quiz-core/play";
import type { LastMark, MarkingInput, MarkingTeam } from "@simeonts/quizzard-quiz-online/host";

/** The languages the probe speaks. */
export type ProbeLang = "en" | "bg" | "de";

/** The cases, by the id in `?case=`. */
export const CASE_IDS = ["bush", "pyramid", "points", "mixed", "choice", "truefalse", "digit", "number", "thirteen", "long"] as const;
export type CaseId = (typeof CASE_IDS)[number];

/** A case: the marking's input without the marks, the marks it starts with, a right answer's points. */
export interface ProbeCase {
  readonly input: Omit<MarkingInput, "marks" | "itemMarks" | "last" | "points">;
  readonly marks: Readonly<Record<string, boolean>>;
  readonly itemMarks: Readonly<Record<string, readonly (boolean | null)[]>>;
  readonly last?: LastMark;
  readonly worth: number;
}

/** The words of the cases in one language. */
const TEXTS = {
  bg: { round1: "Рунд 1/4 · История", round3: "Рунд 3/4 · Златна пирамида", bush: "Кой американски президент обяви „войната срещу тероризма“?", bushRight: "Джордж Буш", bushes: ["Джордж Буш", "джордж  буш ", "Буш", "Джордж Буш-младши", "Клинтън"], danube: "Назовете 4 държави, през които тече Дунав.", countries: ["Германия", "Австрия", "Словакия", "Унгария", "Хърватия", "Сърбия", "България", "Румъния", "Молдова", "Украйна"], others: ["Влахия", "Чехия", "Словения"], capital: "Коя е столицата на Франция?", planet: "Коя планета е най-близо до Слънцето?", truth: "Луната е по-голяма от Земята.", digit: "Последната цифра на кода на сейфа?", height: "Колко метра е висок Мусала (закръглено)?", trueText: "Вярно", falseText: "Невярно" },
  en: { round1: "Round 1/4 · History", round3: "Round 3/4 · Golden pyramid", bush: "Which US president declared the “war on terror”?", bushRight: "George Bush", bushes: ["George Bush", "george  bush ", "Bush", "George Bush Jr.", "Clinton"], danube: "Name 4 countries the Danube flows through.", countries: ["Germany", "Austria", "Slovakia", "Hungary", "Croatia", "Serbia", "Bulgaria", "Romania", "Moldova", "Ukraine"], others: ["Wallachia", "Czechia", "Slovenia"], capital: "What is the capital of France?", planet: "Which planet is closest to the Sun?", truth: "The Moon is bigger than the Earth.", digit: "The last digit of the safe’s code?", height: "How high is Musala in metres (rounded)?", trueText: "True", falseText: "False" },
  de: { round1: "Runde 1/4 · Geschichte", round3: "Runde 3/4 · Goldene Pyramide", bush: "Welcher US-Präsident rief den „Krieg gegen den Terror“ aus?", bushRight: "George Bush", bushes: ["George Bush", "george  bush ", "Bush", "George Bush Jr.", "Clinton"], danube: "Nennt 4 Länder, durch die die Donau fließt.", countries: ["Deutschland", "Österreich", "Slowakei", "Ungarn", "Kroatien", "Serbien", "Bulgarien", "Rumänien", "Moldau", "Ukraine"], others: ["Walachei", "Tschechien", "Slowenien"], capital: "Was ist die Hauptstadt Frankreichs?", planet: "Welcher Planet ist der Sonne am nächsten?", truth: "Der Mond ist größer als die Erde.", digit: "Die letzte Ziffer des Tresorcodes?", height: "Wie hoch ist der Musala in Metern (gerundet)?", trueText: "Wahr", falseText: "Falsch" },
} as const satisfies Record<ProbeLang, Readonly<Record<string, string | readonly string[]>>>;

type Texts = (typeof TEXTS)[ProbeLang];

/** The five teams of the screens on paper (a 40-character name among them). */
const FIVE: readonly MarkingTeam[] = [
  { id: "t1", name: "Умните глави", hero: "wizard", colour: 0 },
  { id: "t2", name: "MonkY", hero: "monkey", colour: 1 },
  { id: "t3", name: "Последните в класирането, първи на бара!", hero: "stichy", colour: 2 },
  { id: "t4", name: "MishiMaus", hero: "rat", colour: 3 },
  { id: "t5", name: "Бирени детективи", hero: "duck", colour: 4 },
];

/** Six teams: one more for the row of no answer. */
const SIX: readonly MarkingTeam[] = [...FIVE, { id: "t6", name: "Сови", hero: "alien", colour: 5 }];

const HEROES = ["wizard", "alien", "duck", "unicorn", "stichy", "monkey", "rat"] as const;

/** Thirteen teams (the most a game has), the heroes over again in the thirteen team colours. */
const THIRTEEN: readonly MarkingTeam[] = Array.from({ length: 13 }, (_, index) => ({ id: `t${String(index + 1)}`, name: `Отбор ${String(index + 1)}`, hero: HEROES[index % HEROES.length] ?? "wizard", colour: index }));

const question = (id: string, prompt: string, answer: Answer): Question => ({ id, kind: "text", prompt, answer });
const open = (text: string): Given => ({ type: "open", text });
const byTeam = <T>(teams: readonly MarkingTeam[], values: readonly T[]): Record<string, T> => Object.fromEntries(teams.flatMap((team, index) => (values[index] === undefined ? [] : [[team.id, values[index]]])));

/** The input of a case: the round's place and the teams. */
function base(t: Texts, q: Question, teams: readonly MarkingTeam[], answers: Readonly<Record<string, Given | null>>, more: Partial<ProbeCase["input"]> = {}): ProbeCase["input"] {
  return { question: q, no: 3, of: 6, asks: 1, lang: "en", labels: { trueText: t.trueText, falseText: t.falseText }, kicker: t.round1, teams, answers, done: [true, true, false, true, false, false], ...more };
}

/** H5a / H4a: "Bush" proposed for two teams, one marked right, two open. */
function bush(t: Texts): ProbeCase {
  const answers = byTeam(FIVE, t.bushes.map(open));
  return { input: base(t, question("bush", t.bush, { type: "open", text: t.bushRight }), FIVE, answers), marks: { t4: true }, itemMarks: {}, last: { text: t.bushes[3], right: true }, worth: 1 };
}

/** H5b: a Golden pyramid's last question, three answers marked, three proposed, three open. */
function pyramid(t: Texts): ProbeCase {
  const [de, at, , hu, , rs, bg, ro] = t.countries;
  const [wa, cz, si] = t.others;
  const lists = [[bg, ro, rs, at], [bg, ro, de, wa], [bg, rs, hu, cz], [bg, ro, de, si], [bg, ro, rs, at]];
  const answers = byTeam(FIVE, lists.map((items): Given => ({ type: "list", items })));
  const marked = (items: readonly string[]): (boolean | null)[] => items.map((item) => (item === bg || item === ro || item === rs ? true : null));
  const input = base(t, question("danube", t.danube, { type: "list", items: [...t.countries] }), FIVE, answers, { no: 4, of: 4, asks: 4, kicker: t.round3, done: [true, true, true, false] });
  return { input, marks: {}, itemMarks: byTeam(FIVE, lists.map(marked)), last: { text: rs, right: true }, worth: 1 };
}

/** A question whose answers are tapped: every row is the app's. */
function tapped(t: Texts, id: CaseId, prompt: string, answer: Answer, given: readonly Given[]): ProbeCase {
  return { input: base(t, question(id, prompt, answer), FIVE, byTeam(FIVE, given)), marks: {}, itemMarks: {}, worth: 1 };
}

/** Each case in a language. */
export function probeCase(id: CaseId, lang: ProbeLang): ProbeCase {
  const t = TEXTS[lang];
  const long = (seed: string): string => `${seed} `.repeat(60).slice(0, 300);
  switch (id) {
    case "bush":
      return bush(t);
    case "points":
      return { ...bush(t), marks: { t1: true, t2: true, t3: false, t4: true, t5: false }, last: { text: t.bushes[4], right: false }, input: { ...bush(t).input, done: [true, true, true, true, true, true] } };
    case "pyramid":
      return pyramid(t);
    case "mixed":
      return { input: base(t, question("paris", t.capital, { type: "open", text: "Paris" }), SIX, byTeam(SIX, [open("Paris"), open(" paris"), open("PARIS  "), open("Lyon"), null, open("   ")]), { no: 1, of: 3, done: [false, false, false] }), marks: {}, itemMarks: {}, worth: 2 };
    case "choice":
      return tapped(t, id, t.planet, { type: "choice", options: [{ id: "a", text: "Меркурий" }, { id: "b", text: "Венера" }, { id: "c", text: "Марс" }], correct: ["a"] }, [{ type: "choice", picked: ["a"] }, { type: "choice", picked: ["b"] }, { type: "choice", picked: ["a"] }, { type: "choice", picked: ["c"] }, { type: "choice", picked: [] }]);
    case "truefalse":
      return tapped(t, id, t.truth, { type: "trueFalse", correct: false }, [{ type: "trueFalse", value: false }, { type: "trueFalse", value: true }, { type: "trueFalse", value: false }, { type: "trueFalse", value: false }]);
    case "digit":
      return tapped(t, id, t.digit, { type: "digit", digit: 7 }, [{ type: "digit", digit: 7 }, { type: "digit", digit: 3 }, { type: "digit", digit: 7 }, { type: "digit", digit: 0 }, { type: "digit", digit: 7 }]);
    case "number":
      return tapped(t, id, t.height, { type: "number", value: 2925 }, [{ type: "number", text: "2925" }, { type: "number", text: "2 925" }, { type: "number", text: "2900" }, { type: "number", text: "2925" }]);
    case "thirteen":
      return { input: base(t, question("paris13", t.capital, { type: "open", text: "Paris" }), THIRTEEN, byTeam(THIRTEEN, THIRTEEN.map((_, index) => open(index % 2 === 0 ? "Paris" : "paris")))), marks: {}, itemMarks: {}, worth: 1 };
    case "long":
      return { input: base(t, question("long", t.capital, { type: "open", text: "Paris" }), FIVE, byTeam(FIVE, [open(long("Paris, the city of light on the Seine")), open(long("Ville-Lumière")), open("Paris"), open(long("Париж")), null])), marks: {}, itemMarks: {}, worth: 1 };
  }
}
