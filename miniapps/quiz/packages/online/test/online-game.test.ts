// The online game's rules (online ARCHITECTURE §3, §6; SPEC B3, B7, O8): the lobby, Start and a late join through
// today's team moves, a removed team, "next" held until the room's frozen answers arrive and refused while an answer
// waits for its mark, marks of a group and their Undo, points by hand for one team only, and the way back to a game on
// this device, after which every move is the player's own.
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { type GameAction, type GameState, step } from "@simeonts/quizzard-quiz-player";
import { isSolo, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { describe, expect, it } from "vitest";
import { asTeam, fold, gameExtension, onlineOf, onlineStep, sheetOf } from "../src/host/index.ts";
import { gameOf, quizFile, quizOf } from "./quiz.ts";
import { type Table, onTeamsScreen, started, tableOf } from "./walk.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };
/** r1: q1 open "Paris" (1 point), q2 true/false true (2 points); r2: a free game kept by hand. */
const ROUNDS: readonly Round[] = [
  { id: "r1", kind: "standard", name: "r1", defaults: DEFAULTS, questions: [{ id: "q1", kind: "text", prompt: "?", answer: { type: "open", text: "Paris" } }, { id: "q2", kind: "text", prompt: "?", answer: { type: "trueFalse", correct: true }, points: { value: 2 } }] },
  { id: "r2", kind: "task", name: "r2", defaults: DEFAULTS, questions: [{ id: "t1", kind: "text", prompt: "Draw", answer: { type: "none" } }] },
];
const FILE: QuizFile = quizFile(ROUNDS);

/** The game moved to a screen by its kind and question or round. */
function goTo(table: Table, state: GameState, screen: string, id: string): GameState {
  const index = state.screens.findIndex((each) => each.screen === screen && (each.questionId ?? each.roundId) === id);
  if (index < 0) throw new Error(`no screen ${screen} ${id}`);
  return table.move(state, { type: "jump", index });
}

/** A team's sheet in an online game. */
function sheetIn(state: GameState, teamId: string | undefined): ReturnType<typeof sheetOf> {
  const online = onlineOf(state);
  if (online === undefined) throw new Error("not online");
  return sheetOf(online, teamId ?? "");
}

/** The team ids of a started game, in order. */
const idsOf = (state: GameState): string[] => state.teams.map((team) => team.id);

/** Owls (seat 1) and Cats (seat 2) have answered q1 "Paris" and "x" and q2 true and nothing; the game is on r1's score screen. */
function atScore(table: Table): GameState {
  let game = goTo(table, started(table, FILE, ["Owls", "Cats"]), "question", "q1");
  game = table.apply(game, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Paris" }, 2: { type: "open", text: "x" } } });
  game = goTo(table, game, "question", "q2");
  game = table.apply(game, { type: "frozen", q: "q2", by: { 1: { type: "trueFalse", value: true } } });
  return goTo(table, game, "score", "r1");
}

describe("the lobby and Start", () => {
  it("opens in the lobby with the default teams kept, sheets for them, and nobody joined", () => {
    const table = tableOf(FILE);
    const game = table.apply(onTeamsScreen(table, gameOf(FILE, 3)), { type: "opened", pin: "482913", joinUrl: "https://quizmage.com/join#482913", lang: "bg" });
    expect(onlineOf(game)).toMatchObject({ v: 1, pin: "482913", lang: "bg", link: "on", phase: "lobby", lobby: [], seats: {} });
    expect(Object.keys(onlineOf(game)?.sheets ?? {})).toEqual(idsOf(game));
    expect(game.teams).toHaveLength(3);
    expect(table.move(game, { type: "next" })).toBe(game);
  });

  it("keeps the phones in the order they joined; a rename, away and gone; one that joined while the host was away and sleeps", () => {
    const table = tableOf(FILE);
    let game = table.apply(gameOf(FILE), { type: "opened", pin: "1", joinUrl: "u", lang: "en" });
    for (const [seat, name] of [[1, "Owls"], [2, "Cats"], [3, "Dogs"]] as const) game = table.apply(game, { type: "seat", seat, name, hero: "wizard", state: "in" });
    game = table.apply(game, { type: "seat", seat: 2, name: "Lions", hero: "banana-nerd", state: "in" });
    expect(table.apply(game, { type: "seat", seat: 3, name: "Dogs", hero: "wizard", state: "away" })).toEqual(game);
    expect(onlineOf(table.apply(game, { type: "seat", seat: 9, name: "New", hero: "wizard", state: "away" }))?.lobby.at(-1)).toEqual({ seat: 9, name: "New", hero: "wizard" });
    expect(table.apply(game, { type: "seat", seat: 9, name: "New", hero: "wizard", state: "gone" })).toEqual(game);
    game = table.apply(game, { type: "seat", seat: 1, name: "Owls", hero: "wizard", state: "gone" });
    expect(onlineOf(game)?.lobby).toEqual([{ seat: 2, name: "Lions", hero: "banana-nerd" }, { seat: 3, name: "Dogs", hero: "wizard" }]);
  });

  it("Start makes a team per phone in place of the default ones, then moves on", () => {
    const table = tableOf(FILE);
    const lobby = table.apply(onTeamsScreen(table, gameOf(FILE, 3)), { type: "opened", pin: "1", joinUrl: "u", lang: "en" });
    const game = started(table, FILE, ["Owls", "Cats"], 3);
    expect(game.teams.map((team) => team.name)).toEqual(["Owls", "Cats"]);
    expect(idsOf(game).some((id) => idsOf(lobby).includes(id))).toBe(false);
    const online = onlineOf(game);
    expect(online?.phase).toBe("play");
    expect(online?.lobby).toEqual([]);
    expect(Object.values(online?.seats ?? {})).toEqual([1, 2]);
    expect(Object.keys(online?.sheets ?? {})).toEqual(idsOf(game));
    // Start is pressed on the teams screen and moves on to the screen after it.
    expect(game.index).toBe(lobby.index + 1);
  });

  it("thirteen phones with three default teams give thirteen teams, each in a colour of its own (never a fourteenth, never none); a fourteenth phone waits outside", () => {
    const table = tableOf(FILE);
    const names = Array.from({ length: 14 }, (_, index) => `P${String(index + 1)}`);
    const game = started(table, FILE, names, 3);
    expect(game.teams.map((team) => team.name)).toEqual(names.slice(0, 13));
    expect(game.teams.map((team) => team.colour)).toEqual(Array.from({ length: 13 }, (_, index) => index));
  });

  it("one phone makes a one-team online game, which is never solo — only its game alone is", () => {
    const table = tableOf(FILE);
    const game = started(table, FILE, ["Owls"]);
    const id = idsOf(game)[0] ?? "";
    expect(game.teams).toHaveLength(1);
    expect(isSolo(game)).toBe(false);
    const alone = asTeam(game, id);
    expect(isSolo(alone)).toBe(true);
    expect("online" in alone).toBe(false);
    expect(fold(game, id, alone)).toEqual(game);
    expect(() => asTeam(game, "nope")).toThrow(Error);
  });
});

describe("teams during the game", () => {
  it("a phone joining late gets a team with no points, an empty sheet and its seat (B7); seats it knows change nothing", () => {
    const table = tableOf(FILE);
    const game = atScore(table);
    const late = table.apply(game, { type: "seat", seat: 3, name: "Late", hero: "wizard", state: "in" });
    const team = late.teams.at(-1);
    expect(team?.name).toBe("Late");
    expect(onlineOf(late)?.seats[team?.id ?? ""]).toBe(3);
    expect(sheetIn(late, team?.id ?? "")).toEqual({ answers: {}, marks: {} });
    expect(late.scores["r1"]?.[team?.id ?? ""]).toBeUndefined();
    for (const state of ["in", "away", "gone"] as const) expect(table.apply(game, { type: "seat", seat: 1, name: "Owls", hero: "wizard", state })).toBe(game);
    // One that joined while the host was away, and whose phone sleeps, is a team as well; one that left is not.
    expect(table.apply(game, { type: "seat", seat: 7, name: "Away", hero: "wizard", state: "away" }).teams.at(-1)?.name).toBe("Away");
    expect(table.apply(game, { type: "seat", seat: 7, name: "Away", hero: "wizard", state: "gone" })).toBe(game);
  });

  it("a removed team loses its sheet, its seat and — as today's removeTeam — its points and bonus; a rename is today's", () => {
    const table = tableOf(FILE);
    let game = atScore(table);
    const [owls, cats] = idsOf(game);
    game = table.move(table.apply(game, { type: "mark", q: "q1", teams: [owls ?? "", cats ?? ""], right: true }), { type: "addBonus", teamId: cats ?? "", by: 2 });
    expect(game.scores["r1"]?.[cats ?? ""]).toBe(1);
    const removed = table.move(game, { type: "removeTeam", teamId: cats ?? "" });
    expect(idsOf(removed)).toEqual([owls]);
    expect(Object.keys(onlineOf(removed)?.sheets ?? {})).toEqual([owls]);
    expect(Object.keys(onlineOf(removed)?.seats ?? {})).toEqual([owls]);
    expect(removed.scores["r1"]).toEqual({ [owls ?? ""]: 3 });
    expect(removed.bonus).toEqual({});
    const renamed = table.move(removed, { type: "setTeamName", teamId: owls ?? "", name: "Night owls" });
    expect(renamed.teams[0]?.name).toBe("Night owls");
  });
});

describe("a question the phones answer", () => {
  it("is open on its screen; who answered is kept once, never what", () => {
    const table = tableOf(FILE);
    let game = goTo(table, started(table, FILE, ["Owls", "Cats"]), "question", "q1");
    const [owls] = idsOf(game);
    expect(onlineOf(game)).toMatchObject({ phase: "open", open: { q: "q1", answered: [] } });
    game = table.apply(game, { type: "answered", q: "q1", seat: 1 });
    expect(table.apply(game, { type: "answered", q: "q1", seat: 1 })).toBe(game);
    expect(table.apply(game, { type: "answered", q: "q2", seat: 2 })).toBe(game);
    expect(table.apply(game, { type: "answered", q: "q1", seat: 9 })).toBe(game);
    expect(onlineOf(game)?.open?.answered).toEqual([owls]);
  });

  it("holds 'next' until the room's frozen answers arrive; then every team's answer is final and the move runs", () => {
    const table = tableOf(FILE);
    const open = goTo(table, started(table, FILE, ["Owls", "Cats", "Dogs"]), "question", "q1");
    const held = table.move(open, { type: "next", wide: true });
    expect(held.index).toBe(open.index);
    expect(onlineOf(held)).toMatchObject({ phase: "locking", pending: { type: "next", wide: true } });
    expect(onlineOf(table.move(held, { type: "next" }))?.pending).toEqual({ type: "next", wide: true });
    // Seat 2 sent a choice to an open question (it does not fit: no answer); seat 3 sent nothing.
    const done = table.apply(held, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Paris" }, 2: { type: "choice", picked: ["a"] } } });
    expect(done.index).toBe(open.index + 1);
    const [owls, cats, dogs] = idsOf(done).map((id) => sheetIn(done, id));
    expect(owls).toEqual({ answers: { q1: { type: "open", text: "Paris" } }, marks: {}, locked: ["q1"] });
    expect(cats).toEqual({ answers: {}, marks: {}, locked: ["q1"] });
    expect(dogs).toEqual(cats);
    // The move landed on the next question, which the phones answer now.
    expect(onlineOf(done)).toMatchObject({ phase: "open", open: { q: "q2", answered: [] } });
    expect(done.solo).toBeUndefined();
  });

  it("a frozen set for an unknown question, or before 'next', changes the answers only", () => {
    const table = tableOf(FILE);
    const open = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    expect(table.apply(open, { type: "frozen", q: "nope", by: {} })).toBe(open);
    const early = table.apply(open, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Lima" } } });
    expect(early.index).toBe(open.index);
    expect(onlineOf(early)?.phase).toBe("revealed");
    // The same set again (a reload's picture) changes nothing; the question is not asked again.
    expect(onlineOf(table.apply(early, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Lima" } } }))?.sheets).toEqual(onlineOf(early)?.sheets);
    expect(table.move(early, { type: "back" }).index).toBe(open.index - 1);
    expect(onlineOf(table.move(early, { type: "back" }))?.phase).toBe("revealed");
    expect(onlineOf(table.move(early, { type: "next" }))?.open?.q).toBe("q2");
  });

  it("the timer's own move on waits too: the time stops and a 'next' is kept for the frozen answers", () => {
    const table = tableOf(FILE);
    const open = table.move(goTo(table, started(table, FILE, ["Owls"]), "question", "q1"), { type: "timerStart" });
    const up = table.move(open, { type: "tick", ms: 10_000 });
    expect(up.timer.status).toBe("cue");
    expect(onlineOf(up)?.phase).toBe("locking");
    const held = table.move(up, { type: "tick", ms: 5_000 });
    expect(held.index).toBe(open.index);
    expect(held.timer.status).toBe("done");
    expect(onlineOf(held)?.pending).toEqual({ type: "next" });
    const done = table.apply(held, { type: "frozen", q: "q1", by: {} });
    expect(done.index).toBe(open.index + 1);
  });

  it("Back and a jump wait too: the question is awaited on its screen until the room's answers come, then the move runs", () => {
    const table = tableOf(FILE);
    const open = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    const back = table.move(open, { type: "back" });
    expect(back.index).toBe(open.index);
    expect(onlineOf(back)).toMatchObject({ phase: "locking", open: { q: "q1" }, pending: { type: "back" } });
    expect(table.apply(back, { type: "frozen", q: "q1", by: {} }).index).toBe(open.index - 1);
  });
});

describe("marking and points", () => {
  it("'next' stays on the score screen while a team has an answer to mark, as alone; a group mark marks every team of it", () => {
    const table = tableOf(FILE);
    const game = atScore(table);
    const [owls, cats] = idsOf(game);
    const nudged = table.move(table.move(game, { type: "next" }), { type: "next" });
    expect(nudged.index).toBe(game.index);
    expect(nudged.soloNudge).toBe(1);
    const marked = table.apply(game, { type: "mark", q: "q1", teams: [owls ?? "", cats ?? "", "nope"], right: true });
    expect(sheetIn(marked, owls ?? "").marks).toEqual({ q1: true });
    expect(sheetIn(marked, cats ?? "").marks).toEqual({ q1: true });
    expect(marked.scores["r1"]).toEqual({ [owls ?? ""]: 3, [cats ?? ""]: 1 });
    const on = table.move(table.move(marked, { type: "next" }), { type: "next" });
    expect(on.index).toBe(game.index + 1);
    expect(marked.solo).toBeUndefined();
  });

  it("Undo puts back the marks of the last mark and their points; one level", () => {
    const table = tableOf(FILE);
    const game = atScore(table);
    const [owls, cats] = idsOf(game);
    const first = table.apply(game, { type: "mark", q: "q1", teams: [owls ?? ""], right: true });
    const second = table.apply(first, { type: "mark", q: "q1", teams: [cats ?? ""], right: false });
    const undone = table.apply(second, { type: "undoMark" });
    expect(onlineOf(undone)?.sheets).toEqual(onlineOf(first)?.sheets);
    expect(undone.scores).toEqual(first.scores);
    expect(table.apply(undone, { type: "undoMark" })).toBe(undone);
    // A refused mark (the same mark again, a question that takes none) changes nothing and keeps Undo as it was.
    expect(table.apply(first, { type: "mark", q: "q1", teams: [owls ?? ""], right: true })).toBe(first);
    // A move to another screen ends Undo.
    const marked = table.apply(first, { type: "mark", q: "q1", teams: [cats ?? ""], right: true });
    expect(onlineOf(table.move(table.move(marked, { type: "next" }), { type: "next" }))?.undo).toBeUndefined();
  });

  it("points typed for one team keep that team's round by hand; the other teams' are still counted from marks (B3)", () => {
    const table = tableOf(FILE);
    const game = atScore(table);
    const [owls, cats] = idsOf(game);
    const typed = table.move(game, { type: "setScore", roundId: "r1", teamId: owls ?? "", value: 5 });
    expect(sheetIn(typed, owls ?? "").byHand).toEqual(["r1"]);
    expect(sheetIn(typed, cats ?? "").byHand).toBeUndefined();
    const marked = table.apply(typed, { type: "mark", q: "q1", teams: [owls ?? "", cats ?? ""], right: true });
    expect(marked.scores["r1"]).toEqual({ [owls ?? ""]: 5, [cats ?? ""]: 1 });
    const unmarked = table.apply(marked, { type: "mark", q: "q1", teams: [cats ?? ""], right: false });
    expect(unmarked.scores["r1"]).toEqual({ [owls ?? ""]: 5, [cats ?? ""]: 0 });
    // The team kept by hand waits for no mark: only Cats' answer counted.
    expect(table.move(table.move(unmarked, { type: "next" }), { type: "next" }).index).toBe(game.index + 1);
  });
});

describe("back to a game on this device (O8)", () => {
  /** The same moves made through the online reducer and through the player's own. */
  function samePlay(table: Table, from: GameState, actions: readonly GameAction[]): void {
    let online = from;
    let plain = from;
    for (const action of actions) {
      online = table.move(online, action);
      plain = step(plain, action, screenKinds, table.quiz);
      expect(online).toEqual(plain);
    }
  }
  const LATER: readonly GameAction[] = [{ type: "next" }, { type: "next" }, { type: "setScore", roundId: "r2", teamId: "t4", value: 3 }, { type: "back" }, { type: "next" }, { type: "next" }, { type: "addTeam", name: "New" }, { type: "next" }];

  it.each(["byHand", "closed"] as const)("%s drops the online part; teams, points and bonus stay; every later move is today's", (type) => {
    const table = tableOf(FILE);
    const game = table.move(table.apply(atScore(table), { type: "mark", q: "q1", teams: ["t3", "t4"], right: true }), { type: "addBonus", teamId: "t4", by: 1 });
    const plain = table.apply(game, { type });
    expect("online" in plain).toBe(false);
    expect(plain.solo).toBeUndefined();
    expect({ teams: plain.teams, scores: plain.scores, bonus: plain.bonus }).toEqual({ teams: game.teams, scores: game.scores, bonus: game.bonus });
    expect(table.apply(plain, { type: "byHand" })).toBe(plain);
    samePlay(table, plain, LATER);
  });

  it("a one-team game goes on alone with the team's sheet: the same points, and today's moves from there", () => {
    const table = tableOf(FILE);
    let game = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    game = goTo(table, table.apply(game, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Paris" } } }), "score", "r1");
    game = table.apply(game, { type: "mark", q: "q1", teams: ["t3"], right: true });
    const alone = table.apply(game, { type: "byHand" });
    expect(isSolo(alone)).toBe(true);
    expect(alone.solo).toEqual(sheetIn(game, "t3"));
    expect(alone.scores).toEqual(game.scores);
    expect(table.move(table.move(alone, { type: "next" }), { type: "next" }).scores).toEqual(game.scores);
    samePlay(table, alone, [{ type: "next" }, { type: "next" }, { type: "next" }, { type: "setScore", roundId: "r2", teamId: "t3", value: 2 }, { type: "next" }]);
  });
});

describe("a game that is not online", () => {
  it("moves as the player's own reducer and takes no online event but 'opened'", () => {
    const table = tableOf(FILE);
    const game = gameOf(FILE, 2);
    expect(table.move(game, { type: "next" })).toEqual(step(game, { type: "next" }, screenKinds, table.quiz));
    expect(table.apply(game, { type: "link", link: "away" })).toBe(game);
    const wrapped = gameExtension({ quiz: quizOf(FILE), key: () => null }).step(step);
    const started2 = started(table, FILE, ["Owls"]);
    // Without the quiz the player's own move runs, online or not.
    expect(wrapped(started2, { type: "next" })).toEqual(step(started2, { type: "next" }));
  });

  it("applies nothing before the player handed in its reducer", () => {
    const extension = gameExtension({ quiz: quizOf(FILE), key: () => null });
    const game = gameOf(FILE);
    expect(extension.apply(game, { type: "opened", pin: "1", joinUrl: "u", lang: "en" })).toBe(game);
  });

  it("the link and a room opened again (a reload) keep the game", () => {
    const table = tableOf(FILE);
    const game = atScore(table);
    const away = table.apply(game, { type: "link", link: "away" });
    expect(onlineOf(away)?.link).toBe("away");
    expect(table.apply(away, { type: "link", link: "away" })).toBe(away);
    const again = onlineStep(away, { type: "opened", pin: "999999", joinUrl: "v", lang: "de" }, { inner: step, quiz: table.quiz });
    expect(onlineOf(again)).toEqual({ ...onlineOf(away), pin: "999999", joinUrl: "v", lang: "de", link: "on" });
  });
});
