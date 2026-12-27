// The online game's part of the saved game (online ARCHITECTURE §3 "Saved games", §6 "The host reloads"; PLAN fence 4):
// written beside the player's fields with the host key, read back after the player's own `restore` — the same online
// game, with the link away; 0.66's saved games open unchanged; anything garbled leaves the plain team game; and a
// one-team save, which the player's restore reads as a game alone, loses the `solo` that restore wrote.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { type GameAction, type GameState, restore, toSaved } from "@simeonts/quizzard-quiz-player";
import { isSolo } from "@simeonts/quizzard-quiz-player/kit";
import { describe, expect, it } from "vitest";
import { type Online, onlineOf, readHostKey, savedPart } from "../src/host/index.ts";
import { gameOf, quizFile, quizOf } from "./quiz.ts";
import { type Table, started, tableOf } from "./walk.ts";

// Because the file is test data the player's suite wrote with 0.66's `toSaved`: the two keys are known to be there.
const FIXTURES = JSON.parse(readFileSync(join(import.meta.dirname, "../../player/test/fixtures/saved-0.66.json"), "utf8")) as { readonly team: Readonly<Record<string, unknown>>; readonly solo: Readonly<Record<string, unknown>> };

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };
/** r1: q1 open "Paris", q2 true/false; r2: a list of 2 in a Golden pyramid is not needed — a free game kept by hand. */
const FILE: QuizFile = quizFile([
  { id: "r1", kind: "standard", name: "r1", defaults: DEFAULTS, questions: [{ id: "q1", kind: "text", prompt: "?", answer: { type: "open", text: "Paris" } }, { id: "q2", kind: "text", prompt: "?", answer: { type: "trueFalse", correct: true }, points: { value: 2 } }] },
  { id: "r2", kind: "task", name: "r2", defaults: DEFAULTS, questions: [{ id: "t1", kind: "text", prompt: "Draw", answer: { type: "none" } }] },
]);
const QUIZ = quizOf(FILE);

/** The player's `quizFile([2, 1])` (P/test/helpers.ts), which 0.66's team save was played on. */
function playerQuiz(): QuizFile {
  const round = (n: number, count: number): Round => ({ id: `r${String(n)}`, kind: "standard", name: `Round ${String(n)}`, defaults: DEFAULTS, questions: Array.from({ length: count }, (_, index) => ({ id: `q${String(n)}.${String(index + 1)}`, kind: "text", prompt: `Question ${String(index + 1)}`, answer: { type: "open", text: `Answer ${String(index + 1)}` } })) });
  return quizFile([round(1, 2), round(2, 1)], 3);
}

/** What the player stores: its own fields and the extension's part. */
function stored(state: GameState, key: string | null = "k3y"): Readonly<Record<string, unknown>> {
  return { ...toSaved(state), ...savedPart({ quiz: QUIZ, key: () => key }).write(state) };
}

/** The game as the player opens it again: its restore, then the extension's `read`. */
function reopened(saved: unknown, teams: number): GameState {
  const fresh = gameOf(FILE, teams);
  return savedPart({ quiz: QUIZ, key: () => null }).read(restore(fresh, saved, QUIZ), saved);
}

/** Owls and Cats on r1's score screen: answers in, Owls' q1 marked, "next" held on q2 is not — a plain mid-game. */
function midGame(table: Table, names: readonly string[] = ["Owls", "Cats"]): GameState {
  let game = started(table, FILE, names);
  game = table.move(game, { type: "jump", index: game.screens.findIndex((screen) => screen.questionId === "q1") });
  game = table.apply(game, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Paris" }, 2: { type: "open", text: "Lima" } } });
  game = table.move(game, { type: "jump", index: game.screens.findIndex((screen) => screen.questionId === "q2") });
  game = table.apply(game, { type: "frozen", q: "q2", by: { 1: { type: "trueFalse", value: true } } });
  game = table.move(game, { type: "jump", index: game.screens.findIndex((screen) => screen.screen === "score" && screen.roundId === "r1") });
  return table.apply(game, { type: "mark", q: "q1", teams: ["t3"], right: true });
}

describe("a saved online game", () => {
  it("comes back the same: teams, points, sheets, seats — the link away, no Undo", () => {
    const game = midGame(tableOf(FILE));
    const back = reopened(stored(game), 2);
    const online = onlineOf(game);
    expect(online?.undo).toBeDefined();
    expect(onlineOf(back)).toEqual({ ...online, link: "away", undo: undefined, lastMark: undefined });
    expect(back.teams).toEqual(game.teams);
    expect(back.scores).toEqual(game.scores);
    expect(back.solo).toBeUndefined();
  });

  it("keeps a held 'next', the open question and who answered", () => {
    const table = tableOf(FILE);
    let game = started(table, FILE, ["Owls", "Cats"]);
    game = table.move(game, { type: "jump", index: game.screens.findIndex((screen) => screen.questionId === "q1") });
    game = table.move(table.apply(game, { type: "answered", q: "q1", seat: 2 }), { type: "next", wide: false });
    const back = reopened(stored(game), 2);
    expect(onlineOf(back)).toMatchObject({ phase: "locking", open: { q: "q1", answered: ["t4"] }, pending: { type: "next", wide: false } });
  });

  it("keeps the other questions of the open one's screen: those of its round, each once, never the open one or a stranger", () => {
    const table = tableOf(FILE);
    let game = started(table, FILE, ["Owls", "Cats"]);
    game = table.move(game, { type: "jump", index: game.screens.findIndex((screen) => screen.questionId === "q1") });
    const saved = stored(game);
    const online = saved["online"] as Readonly<Record<string, unknown>>;
    const withMore = (more: unknown): unknown => ({ ...saved, online: { ...online, open: { q: "q1", answered: [], more } } });
    expect(onlineOf(reopened(withMore(["q2", "q2", "q1", "t1", "nope", 7]), 2))?.open).toEqual({ q: "q1", answered: [], more: ["q2"] });
    expect(onlineOf(reopened(withMore("q2"), 2))?.open).toEqual({ q: "q1", answered: [] });
    expect(onlineOf(reopened(saved, 2))?.open).toEqual({ q: "q1", answered: [] });
  });

  it("holds the host key apart from the game: in the saved part only", () => {
    const game = midGame(tableOf(FILE));
    const saved = stored(game, "secret-key");
    expect(readHostKey(saved)).toBe("secret-key");
    expect(JSON.stringify(game)).not.toContain("secret-key");
    expect(JSON.stringify(reopened(saved, 2))).not.toContain("secret-key");
    expect(readHostKey(stored(game, null))).toBeNull();
    for (const value of [null, 5, {}, { online: 1 }, { online: { key: 3 } }, { online: { key: "" } }]) expect(readHostKey(value)).toBeNull();
  });

  it("writes nothing for a game that is not online", () => {
    expect(savedPart({ quiz: QUIZ, key: () => "k" }).write(gameOf(FILE, 2))).toEqual({});
  });

  it("a one-team save: the player's restore writes `solo` for it, the read drops it — never solo, the same points", () => {
    const game = midGame(tableOf(FILE), ["Owls"]);
    expect(game.scores["r1"]).toEqual({ t3: 3 });
    const saved = stored(game);
    const restored = restore(gameOf(FILE, 1), saved, QUIZ);
    // The precondition: without the online part the save reads as a game alone, and restore wrote its sheet.
    expect(restored.solo).toBeDefined();
    const back = savedPart({ quiz: QUIZ, key: () => null }).read(restored, saved);
    expect(back.solo).toBeUndefined();
    expect(isSolo(back)).toBe(false);
    expect(back.scores).toEqual(game.scores);
    expect(onlineOf(back)?.sheets).toEqual(onlineOf(game)?.sheets);
  });
});

describe("0.66's saved games", () => {
  it.each(["team", "solo"] as const)("the %s save opens through the read unchanged, with no online part", (name) => {
    const file = name === "team" ? playerQuiz() : FILE;
    const quiz = quizOf(file);
    const restored = restore(gameOf(file, name === "team" ? 3 : 1), FIXTURES[name], quiz);
    const read = savedPart({ quiz, key: () => null }).read(restored, FIXTURES[name]);
    expect(read).toBe(restored);
    expect("online" in read).toBe(false);
  });

  it("the team save still writes back as 0.66 wrote it", () => {
    const quiz = quizOf(playerQuiz());
    const part = savedPart({ quiz, key: () => "k" });
    const read = part.read(restore(gameOf(playerQuiz(), 3), FIXTURES.team, quiz), FIXTURES.team);
    expect({ ...toSaved(read), ...part.write(read) }).toEqual(FIXTURES.team);
  });
});

describe("a garbled online part", () => {
  const good = (): Record<string, unknown> => ({ ...stored(midGame(tableOf(FILE))) });
  const onlineIn = (saved: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> => saved["online"] as Readonly<Record<string, unknown>>;
  const broken: readonly [string, (online: Readonly<Record<string, unknown>>) => unknown][] = [
    ["not an object", () => 5],
    ["a list", () => []],
    ["another version", (online) => ({ ...online, v: 2 })],
    ["no PIN", (online) => ({ ...online, pin: 482913 })],
    ["no join address", (online) => ({ ...online, joinUrl: null })],
    ["an unknown language", (online) => ({ ...online, lang: "fr" })],
    ["an unknown phase", (online) => ({ ...online, phase: "paused" })],
    ["no sheets", (online) => ({ ...online, sheets: [] })],
    ["no seats", (online) => ({ ...online, seats: "t3" })],
  ];

  it.each(broken)("%s → the plain team game with its points", (_name, garble) => {
    const saved = good();
    const plain = restore(gameOf(FILE, 2), { ...saved, online: undefined }, QUIZ);
    const back = reopened({ ...saved, online: garble(onlineIn(saved)) }, 2);
    expect(back).toEqual(plain);
    expect("online" in back).toBe(false);
    expect(back.scores).toEqual({ r1: { t3: 3, t4: 0 } });
  });

  it("keeps what fits and drops the rest, entry by entry", () => {
    const saved = good();
    const online = onlineIn(saved);
    const sheets = online["sheets"] as Readonly<Record<string, Readonly<Record<string, unknown>>>>;
    const t3 = sheets["t3"] ?? {};
    const messy = {
      ...online,
      lobby: [{ seat: 1, name: "x", hero: "wizard" }],
      seats: { t3: 1, t4: 1, t9: 2 },
      sheets: { ...sheets, t3: { ...t3, answers: { ...(t3["answers"] as object), nope: { type: "open", text: "x" }, q2: { type: "open", text: "x" } }, marks: { q1: true, q2: "yes", t1: true }, itemMarks: { q1: [true] }, locked: ["q1", 5, "nope"], byHand: ["r2", "r9"], closed: "r1" }, t9: { answers: {} } },
      open: { q: "nope", answered: [] },
      pending: { type: "back" },
    };
    const back = onlineOf(reopened({ ...saved, online: messy }, 2));
    expect(back?.lobby).toEqual([]);
    expect(back?.seats).toEqual({ t3: 1 });
    expect(Object.keys(back?.sheets ?? {})).toEqual(["t3", "t4"]);
    expect(back?.sheets["t3"]).toEqual({ answers: { q1: { type: "open", text: "Paris" } }, marks: { q1: true }, locked: ["q1"], byHand: ["r2"] });
    expect(back?.open).toBeUndefined();
    expect(back?.pending).toBeUndefined();
  });

  it("reads a list's marks one per answer asked for (a Golden pyramid's)", () => {
    const pyramid: Round = { id: "p", kind: "pyramid", name: "p", defaults: DEFAULTS, questions: [1, 2, 3, 4].map((n) => ({ id: `p${String(n)}`, kind: "text", prompt: "?", answer: { type: "list", items: Array.from({ length: n }, (_, index) => `Item ${String(index)}`) } })) };
    const file = quizFile([pyramid]);
    const quiz = quizOf(file);
    const game = gameOf(file, 2);
    const sheet = { answers: { p2: { type: "list", items: ["Item 0", "x"] } }, marks: { p2: true }, itemMarks: { p2: [true, false, true], p3: [null, null], p4: "x", p1: [5] } };
    const online = { v: 1, pin: "1", joinUrl: "u", lang: "en", phase: "play", lobby: [], seats: {}, sheets: { t1: sheet } };
    const back = onlineOf(savedPart({ quiz, key: () => null }).read(game, { online }));
    expect(back?.sheets).toEqual({ t1: { answers: { p2: { type: "list", items: ["Item 0", "x"] } }, marks: {}, itemMarks: { p2: [true, false] } }, t2: { answers: {}, marks: {} } });
  });

  it("reads the lobby of a game saved before Start, entry by entry", () => {
    const table = tableOf(FILE);
    let lobby = table.apply(gameOf(FILE, 2), { type: "opened", pin: "1", joinUrl: "u", lang: "en" });
    lobby = table.apply(lobby, { type: "seat", seat: 1, name: "Owls", hero: "wizard", state: "in" });
    const saved = stored(lobby);
    const online = onlineIn(saved);
    const entries = [...(online["lobby"] as unknown[]), { seat: 1, name: "Twice", hero: "x" }, { seat: 0, name: "x", hero: "x" }, { seat: 2, name: "y".repeat(41), hero: "x" }, { seat: 3, name: "ok", hero: 4 }, "x"];
    const back: Online | undefined = onlineOf(reopened({ ...saved, online: { ...online, lobby: entries } }, 2));
    expect(back?.lobby).toEqual([{ seat: 1, name: "Owls", hero: "wizard" }]);
    expect(onlineOf(reopened({ ...saved, online: { ...online, lobby: "x" } }, 2))?.lobby).toEqual([]);
  });
});

describe("a saved held move", () => {
  /** Owls and Cats with q1 open; a move pressed on it waits for the room. */
  function heldBy(table: Table, action: GameAction): GameState {
    const game = started(table, FILE, ["Owls", "Cats"]);
    return table.move(table.move(game, { type: "jump", index: game.screens.findIndex((screen) => screen.questionId === "q1") }), action);
  }

  it("comes back for Next, Back and a jump, and runs when the room's answers to the open question arrive after the reload", () => {
    const table = tableOf(FILE);
    const q2 = gameOf(FILE, 2).screens.findIndex((screen) => screen.questionId === "q2");
    const frozenSet = { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Paris" } } } as const;
    for (const action of [{ type: "next", wide: true }, { type: "back" }, { type: "jump", index: q2 }] as const) {
      const game = heldBy(table, action);
      const back = reopened(stored(game), 2);
      expect(onlineOf(back)).toMatchObject({ phase: "locking", open: { q: "q1" }, pending: action });
      // The reload changes nothing of what the room's answers then do: the same screen, sheets and points.
      const done = table.apply(back, frozenSet);
      const unbroken = table.apply(game, frozenSet);
      expect(done.index).not.toBe(game.index);
      expect(done.index).toBe(unbroken.index);
      expect(onlineOf(done)?.sheets).toEqual(onlineOf(unbroken)?.sheets);
      expect(done.scores).toEqual(unbroken.scores);
    }
  });

  it("is dropped without the open question it waited for: the game is never kept locking for good", () => {
    const table = tableOf(FILE);
    const game = heldBy(table, { type: "next" });
    const saved = stored(game);
    const online = saved["online"] as Readonly<Record<string, unknown>>;
    for (const open of [undefined, { q: "nope", answered: [] }, "q1"]) {
      const back = reopened({ ...saved, online: { ...online, open } }, 2);
      expect(onlineOf(back)?.pending).toBeUndefined();
      const on = table.move(back, { type: "next" });
      expect(on.index).toBe(game.index + 1);
      expect(onlineOf(on)?.pending).toBeUndefined();
    }
  });

  it("is dropped when it is no held move: another move, a jump off the screens, a garbled one", () => {
    const table = tableOf(FILE);
    const saved = stored(heldBy(table, { type: "next" }));
    const online = saved["online"] as Readonly<Record<string, unknown>>;
    for (const pending of [{ type: "restart" }, { type: "jump", index: 99 }, { type: "jump", index: -1 }, { type: "jump", index: 1.5 }, { type: "jump" }, { type: "setScore", roundId: "r1", teamId: "t3", value: 9 }, "next", null]) {
      expect(onlineOf(reopened({ ...saved, online: { ...online, pending } }, 2))?.pending).toBeUndefined();
    }
    expect(onlineOf(reopened({ ...saved, online: { ...online, pending: { type: "back", wide: "yes" } } }, 2))?.pending).toEqual({ type: "back" });
  });
});
