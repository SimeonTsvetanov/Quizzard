// The stored-input readers of the online game (engineering: every parser of user input gets a property): whatever
// storage gives back, `savedPart.read` never throws and yields either the plain game the player restored or that game
// with a valid online part; `readSheet` never throws and keeps only what fits the quiz. And a sheet's list marks are
// read the way a game alone reads its own (player `readSolo`), so a one-team game handed between them keeps its marks.
import { MAX_SEATS, NAME_MAX, ONLINE_LANGUAGES } from "@simeonts/quizzard-quiz-online-core";
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { type GameState, restore, toSaved } from "@simeonts/quizzard-quiz-player";
import { type Solo, type SoloQuiz, answersOf } from "@simeonts/quizzard-quiz-player/kit";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { readSheet } from "../src/host/game/saved-sheet.ts";
import { type Online, onlineOf, savedPart } from "../src/host/index.ts";
import { gameOf, quizFile, quizOf } from "./quiz.ts";
import { started, tableOf } from "./walk.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };
const OPTIONS = [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }];
/** A standard round with every answer type answered alone and a list (not on the slide there), a pyramid, a Task. */
const ROUNDS: readonly Round[] = [
  {
    id: "r1", kind: "standard", name: "r1", defaults: DEFAULTS, questions: [
      { id: "c", kind: "text", prompt: "?", answer: { type: "choice", options: OPTIONS, correct: ["a"] } },
      { id: "tf", kind: "text", prompt: "?", answer: { type: "trueFalse", correct: true } },
      { id: "o", kind: "text", prompt: "?", answer: { type: "open", text: "Paris" } },
      { id: "n", kind: "text", prompt: "?", answer: { type: "number", value: 7 } },
      { id: "d", kind: "text", prompt: "?", answer: { type: "digit", digit: 3 } },
      { id: "l", kind: "text", prompt: "?", answer: { type: "list", items: ["A", "B"] } },
    ],
  },
  { id: "p", kind: "pyramid", name: "p", defaults: DEFAULTS, questions: [1, 2, 3].map((n) => ({ id: `p${String(n)}`, kind: "text", prompt: "?", answer: { type: "list", items: Array.from({ length: n + 1 }, (_, index) => `Item ${String(index)}`) } })) },
  { id: "t", kind: "task", name: "t", defaults: DEFAULTS, questions: [{ id: "t1", kind: "text", prompt: "Draw", answer: { type: "none" } }] },
];
const FILE: QuizFile = quizFile(ROUNDS);
const QUIZ = quizOf(FILE);
const QUESTION_IDS = ROUNDS.flatMap((round) => round.questions.map((question) => question.id));
/** Every id a saved record might hold: the quiz's questions and rounds, unknown ones, and names an object inherits. */
const anyId = fc.constantFrom(...QUESTION_IDS, "r1", "p", "t", "nope", "constructor", "__proto__", "toString");
const anyMark = fc.oneof(fc.boolean(), fc.constant(null), fc.jsonValue());

/** Mostly a value near the right one, now and then any JSON. */
function nearly<T>(near: fc.Arbitrary<T>): fc.Arbitrary<unknown> {
  return fc.oneof({ weight: 5, arbitrary: near }, { weight: 1, arbitrary: fc.jsonValue() });
}

/** How many answers a question takes on the slide; 0 for one that is not a question of the quiz. */
function asksOf(quiz: SoloQuiz, id: string): number {
  const placed = quiz.questions.get(id);
  return placed === undefined ? 0 : answersOf(placed, quiz);
}

/** Something stored as a team's sheet: mostly of the sheet's shape, any JSON in any place. */
const anySheet: fc.Arbitrary<unknown> = fc.oneof(
  fc.jsonValue(),
  fc.record({
    answers: fc.oneof(fc.jsonValue(), fc.dictionary(anyId, fc.oneof(fc.jsonValue(), fc.record({ type: fc.constantFrom("choice", "trueFalse", "open", "number", "digit", "list", "none"), picked: fc.array(fc.constantFrom("a", "b", "z")), value: fc.boolean(), text: fc.string(), digit: fc.integer({ min: -1, max: 10 }), items: fc.array(fc.string()) }, { requiredKeys: ["type"] })))),
    marks: fc.oneof(fc.jsonValue(), fc.dictionary(anyId, anyMark)),
    itemMarks: fc.oneof(fc.jsonValue(), fc.dictionary(anyId, fc.oneof(fc.jsonValue(), fc.array(anyMark, { maxLength: 6 })))),
    locked: fc.oneof(fc.jsonValue(), fc.array(fc.oneof(anyId, fc.jsonValue()))),
    byHand: fc.oneof(fc.jsonValue(), fc.array(fc.oneof(anyId, fc.jsonValue()))),
    closed: fc.oneof(fc.jsonValue(), fc.array(fc.oneof(anyId, fc.jsonValue()))),
  }, { requiredKeys: [] }),
);

/** Whether a sheet holds only what fits the quiz: questions it asks, marks of the right kind, its rounds. */
function fitsQuiz(sheet: Solo, quiz: SoloQuiz): boolean {
  const isList = (id: string): boolean => quiz.questions.get(id)?.question.answer.type === "list";
  const asked = (id: string): boolean => Object.hasOwn(Object.fromEntries(QUESTION_IDS.map((each) => [each, true])), id) && asksOf(quiz, id) > 0;
  return Object.keys(sheet.answers).every(asked)
    && Object.entries(sheet.marks).every(([id, mark]) => asked(id) && !isList(id) && typeof mark === "boolean")
    && Object.entries(sheet.itemMarks ?? {}).every(([id, marks]) => asked(id) && isList(id) && marks.length === asksOf(quiz, id) && marks.some((mark) => mark !== null))
    && (sheet.locked ?? []).every(asked)
    && [...(sheet.byHand ?? []), ...(sheet.closed ?? [])].every((id) => quiz.rounds.has(id));
}

describe("readSheet", () => {
  it("never throws, keeps only what fits the quiz, and reads its own result back unchanged", () => {
    fc.assert(fc.property(anySheet, (value) => {
      const sheet = readSheet(value, QUIZ);
      expect(fitsQuiz(sheet, QUIZ)).toBe(true);
      expect(readSheet(JSON.parse(JSON.stringify(sheet)), QUIZ)).toEqual(sheet);
    }));
  });

  it("reads a list's marks as a game alone reads its own: marks for the questions answered alone, item marks for lists", () => {
    const anyMarks = fc.record({ marks: fc.dictionary(anyId, anyMark), itemMarks: fc.dictionary(anyId, fc.oneof(fc.jsonValue(), fc.array(anyMark, { maxLength: 6 }))) });
    const alone = gameOf(FILE, 1);
    fc.assert(fc.property(anyMarks, ({ marks, itemMarks }) => {
      const online = readSheet({ answers: {}, marks, itemMarks }, QUIZ);
      const solo = restore(alone, { ...toSaved(alone), solo: { answers: {}, marks, itemMarks } }, QUIZ).solo;
      expect(online.marks).toEqual(solo?.marks ?? {});
      expect(online.itemMarks ?? {}).toEqual(solo?.itemMarks ?? {});
    }));
  });
});

const PHASES: readonly string[] = ["lobby", "play", "open", "locking", "revealed"];

/** Whether an online part read back is one the game can play: every field checked, fitted to the game's teams. */
function isValidOnline(online: Online, state: GameState): boolean {
  const teamIds = state.teams.map((team) => team.id);
  const seats = Object.entries(online.seats);
  const isSeat = (seat: number): boolean => Number.isSafeInteger(seat) && seat >= 1;
  const lobbySeats = online.lobby.map((entry) => entry.seat);
  // Its fields as data: the types say `v` is 1; the property checks that what was read really is.
  const fields: Readonly<Record<string, unknown>> = { ...online };
  return fields["v"] === 1 && online.link === "away" && PHASES.includes(online.phase) && ONLINE_LANGUAGES.some((lang) => lang === online.lang)
    && typeof online.pin === "string" && typeof online.joinUrl === "string"
    && online.lobby.length <= MAX_SEATS && new Set(lobbySeats).size === lobbySeats.length && lobbySeats.every(isSeat)
    && online.lobby.every((entry) => entry.name.length <= NAME_MAX && typeof entry.hero === "string") && (online.phase === "lobby" || online.lobby.length === 0)
    && seats.every(([teamId, seat]) => teamIds.includes(teamId) && isSeat(seat)) && new Set(seats.map(([, seat]) => seat)).size === seats.length
    && JSON.stringify(Object.keys(online.sheets)) === JSON.stringify(teamIds) && Object.values(online.sheets).every((sheet) => fitsQuiz(sheet, QUIZ))
    && (online.open === undefined || (QUIZ.questions.has(online.open.q) && online.open.answered.every((id) => teamIds.includes(id))))
    && (online.pending === undefined || (online.open !== undefined && ["next", "back", "jump"].includes(online.pending.type)))
    && online.undo === undefined;
}

describe("savedPart.read", () => {
  const table = tableOf(FILE);
  const playing = started(table, FILE, ["Owls", "Cats"]);
  // Because the game is online, its saved part is an online part (saved.ts `writeOnline`).
  const baseOnline = savedPart({ quiz: QUIZ, key: () => "k" }).write(playing)["online"] as Readonly<Record<string, unknown>>;
  const base = { ...toSaved(playing), online: baseOnline };
  const teamId = fc.constantFrom("t3", "t4", "t1", "nope", "__proto__");
  /** A stored online part: any JSON, or the game's own with some of its fields replaced by something near or anything. */
  const anyOnline = fc.oneof(
    fc.jsonValue(),
    fc.record({
      v: nearly(fc.constant(1)),
      phase: nearly(fc.constantFrom(...PHASES)),
      lang: nearly(fc.constantFrom("en", "bg", "de", "fr")),
      lobby: nearly(fc.array(fc.record({ seat: nearly(fc.integer({ min: -1, max: 14 })), name: fc.string({ maxLength: 45 }), hero: nearly(fc.string()) }), { maxLength: 15 })),
      seats: nearly(fc.dictionary(teamId, nearly(fc.integer({ min: -1, max: 3 })))),
      sheets: nearly(fc.dictionary(teamId, anySheet)),
      open: nearly(fc.record({ q: nearly(anyId), answered: nearly(fc.array(nearly(teamId))) })),
      pending: nearly(fc.record({ type: fc.constantFrom("next", "back", "jump", "tick", "restart"), wide: nearly(fc.boolean()), index: nearly(fc.integer({ min: -2, max: 40 })) }, { requiredKeys: ["type"] })),
    }, { requiredKeys: [] }).map((fields) => ({ ...baseOnline, ...fields })),
  );

  it("never throws: the plain game the player restored, or that game with a valid online part and no `solo`", () => {
    fc.assert(fc.property(fc.oneof({ weight: 4, arbitrary: anyOnline }, { weight: 1, arbitrary: fc.anything() }), (online) => {
      const saved: unknown = JSON.parse(JSON.stringify({ ...base, online }));
      const restored = restore(gameOf(FILE, 2), saved, QUIZ);
      const read = savedPart({ quiz: QUIZ, key: () => null }).read(restored, saved);
      const part = onlineOf(read);
      if (part === undefined) {
        expect(read).toBe(restored);
        return;
      }
      expect(isValidOnline(part, read)).toBe(true);
      expect(read.solo).toBeUndefined();
      expect({ teams: read.teams, scores: read.scores, index: read.index }).toEqual({ teams: restored.teams, scores: restored.scores, index: restored.index });
    }), { numRuns: 300 });
  });

  it("never throws for anything storage gives back, whole", () => {
    fc.assert(fc.property(fc.anything(), (saved) => {
      const fresh = gameOf(FILE, 2);
      const read = savedPart({ quiz: QUIZ, key: () => null }).read(restore(fresh, saved, QUIZ), saved);
      const part = onlineOf(read);
      expect(part === undefined || isValidOnline(part, read)).toBe(true);
    }));
  });
});
