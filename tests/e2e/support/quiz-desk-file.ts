import { type SeedFile, type SeedRound, pubNight } from "./quiz-ux.ts";

// The quizzes the workspace's specs open (docs/quiz-creator/WORKSPACE.md §6): one with every question kind, answer type
// and round kind, and one as long as a quiz may be.

const DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };

/** Eight options, each about as long as an option gets. */
const LONG_OPTIONS = [
  "The longest river in the world by most measures is the Nile", "The Amazon carries more water than the next seven rivers together", "The Danube touches ten countries", "The Volga is the longest river of Europe",
  "The Rhine starts in Switzerland", "The Loire is the longest river of France", "The Thames is shorter than the Severn", "The Seine ends at Le Havre",
];

const choice = (id: string, prompt: string, options: readonly string[], correct: readonly string[]): object => ({
  id, kind: "text", prompt, answer: { type: "choice", options: options.map((text, index) => ({ id: "abcdefgh".charAt(index), text })), correct },
});

const round = (id: string, kind: string, name: string, questions: readonly object[], change: object = {}): SeedRound => ({ id, kind, name, defaults: { ...DEFAULTS, ...change }, questions });

/** "Pub night" with every kind there is: q1–q6 text, p1–p3 media, an empty round, a pyramid, a Safe, a laugh, a free game, a tiebreak. */
export function everyKind(): SeedFile {
  const base = pubNight();
  const pyramid = [1, 2, 3, 4].map((n) => ({ id: `y${String(n)}`, kind: "text", prompt: `Name ${String(n)} of the Beatles`, answer: { type: "list", items: ["John", "Paul", "George", "Ringo"].slice(0, n) } }));
  const safe = [1, 2, 3, 4, 5].map((n) => ({ id: `s${String(n)}`, kind: "text", prompt: `Which digit is number ${String(n)}?`, answer: { type: "digit", digit: n } }));
  const own = (id: string, prompt: string): object => ({ id, kind: "text", prompt, answer: { type: "none" } });
  const rounds: (SeedRound & { readonly data?: object })[] = [
    round("r1", "standard", "History", [
      { id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" }, explanation: "It splits around two islands.", note: "Accept “Sena”." },
      choice("q2", "Which planet is the largest in our solar system?", ["Saturn", "Jupiter", "Neptune", "Earth"], ["b"]),
      choice("q3", "Which of these sentences are true?", LONG_OPTIONS, ["b", "d"]),
      { id: "q4", kind: "text", prompt: "In which year did the Titanic sink?", answer: { type: "number", value: 1912 } },
      { id: "q5", kind: "text", prompt: "The capital of Canada is Toronto.", answer: { type: "trueFalse", correct: false } },
      { id: "q6", kind: "text", prompt: "Which metal is liquid at room temperature?", answer: { type: "open", text: "" } },
    ]),
    round("r2", "standard", "Music", [
      { id: "p1", kind: "picture", prompt: "What is this test card called?", media: { id: "m-land" }, answer: { type: "open", text: "Colour bars" } },
      { id: "p2", kind: "audio", prompt: "Whose anthem is it?", answer: { type: "open", text: "Bulgaria" } },
      { id: "p3", kind: "video", prompt: "What moves in the clip?", answer: { type: "open", text: "A ball" } },
    ]),
    round("re", "standard", "", []),
    round("rp", "pyramid", "Golden pyramid", pyramid, { answerType: "list" }),
    round("rs", "safe", "The Safe", safe, { answerType: "digit" }),
    { ...round("rl", "laugh", "Make the quizmaster laugh", [own("l1", "")], { seconds: 300, answerType: "none" }), data: { first: 3, second: 1 } },
    { ...round("rk", "task", "Free game", [own("k1", "Build the tallest tower of cards")], { seconds: 180, answerType: "none" }), data: { points: 5 } },
    round("rt", "tiebreak", "Tiebreak", [{ id: "t1", kind: "text", prompt: "How many keys has a piano?", answer: { type: "number", value: 88 } }]),
  ];
  return { ...base, quiz: { ...base.quiz, rounds } };
}

/** A quiz with the most rounds there may be, 20, of 30 questions each. */
export function longestQuiz(): SeedFile {
  const base = pubNight();
  const rounds = Array.from({ length: 20 }, (_round, r) => round(`b${String(r)}`, "standard", `Round about subject ${String(r + 1)}`,
    Array.from({ length: 30 }, (_question, q) => ({ id: `b${String(r)}q${String(q)}`, kind: "text", prompt: `Question ${String(q + 1)} of the subject ${String(r + 1)}, a little longer`, answer: { type: "open", text: "Yes" } }))));
  return { ...base, media: [], quiz: { ...base.quiz, rounds } };
}
