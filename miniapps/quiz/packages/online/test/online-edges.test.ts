// The online game's rules at their edges (review of ON-04): Undo of a mark never writes over what came after it, a
// late frozen set for a question the game has left is ignored, only a move off the open question waits for the room —
// in any direction — and Start happens on the teams screen only.
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { type GameState, step } from "@simeonts/quizzard-quiz-player";
import { screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { describe, expect, it } from "vitest";
import { onlineOf, sheetOf, withOnline } from "../src/host/index.ts";
import { gameOf, quizFile } from "./quiz.ts";
import { type Table, onTeamsScreen, started, tableOf } from "./walk.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };
/** r1: q1 open "Paris" (1 point), q2 true/false true (2 points). */
const ROUNDS: readonly Round[] = [
  { id: "r1", kind: "standard", name: "r1", defaults: DEFAULTS, questions: [{ id: "q1", kind: "text", prompt: "?", answer: { type: "open", text: "Paris" } }, { id: "q2", kind: "text", prompt: "?", answer: { type: "trueFalse", correct: true }, points: { value: 2 } }] },
];
const FILE: QuizFile = quizFile(ROUNDS);

/** The index of a screen by its kind and question or round. */
function indexOf(state: GameState, screen: string, id: string): number {
  const index = state.screens.findIndex((each) => each.screen === screen && (each.questionId ?? each.roundId) === id);
  if (index < 0) throw new Error(`no screen ${screen} ${id}`);
  return index;
}

/** The game moved to a screen by its kind and question or round. */
function goTo(table: Table, state: GameState, screen: string, id: string): GameState {
  return table.move(state, { type: "jump", index: indexOf(state, screen, id) });
}

/** A team's sheet in an online game. */
function sheetIn(state: GameState, teamId: string): ReturnType<typeof sheetOf> {
  const online = onlineOf(state);
  if (online === undefined) throw new Error("not online");
  return sheetOf(online, teamId);
}

/** Owls (seat 1) answered q1 "Lyon" and q2 true, Cats (seat 2) q1 "x"; the game is on r1's score screen, nothing marked. */
function atScore(table: Table): GameState {
  let game = goTo(table, started(table, FILE, ["Owls", "Cats"]), "question", "q1");
  game = table.apply(game, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Lyon" }, 2: { type: "open", text: "x" } } });
  game = goTo(table, game, "question", "q2");
  game = table.apply(game, { type: "frozen", q: "q2", by: { 1: { type: "trueFalse", value: true } } });
  return goTo(table, game, "score", "r1");
}

/** The id of the game's team at a place. */
function teamAt(state: GameState, index: number): string {
  const id = state.teams[index]?.id;
  if (id === undefined) throw new Error(`no team ${String(index)}`);
  return id;
}

describe("Undo of a mark", () => {
  it("ends when the host types points afterwards: the typed round stays by hand, with the typed points", () => {
    const table = tableOf(FILE);
    const game = atScore(table);
    const owls = teamAt(game, 0);
    const marked = table.apply(game, { type: "mark", q: "q1", teams: [owls], right: true });
    expect(marked.scores["r1"]?.[owls]).toBe(3);
    const typed = table.move(marked, { type: "setScore", roundId: "r1", teamId: owls, value: 7 });
    expect(onlineOf(typed)?.undo).toBeUndefined();
    const undone = table.apply(typed, { type: "undoMark" });
    expect(undone).toBe(typed);
    expect(undone.scores["r1"]?.[owls]).toBe(7);
    expect(sheetIn(undone, owls).byHand).toEqual(["r1"]);
  });

  it("ends when a marked team is removed, and with 'Start the game again'", () => {
    const table = tableOf(FILE);
    const game = atScore(table);
    const [owls, cats] = [teamAt(game, 0), teamAt(game, 1)];
    const marked = table.apply(game, { type: "mark", q: "q1", teams: [owls, cats], right: true });
    expect(onlineOf(table.move(marked, { type: "removeTeam", teamId: cats }))?.undo).toBeUndefined();
    expect(onlineOf(table.move(marked, { type: "restart" }))?.undo).toBeUndefined();
  });

  it("outlasts moves that change no sheet and no points: a sound switch, a rename, a phone joining late", () => {
    const table = tableOf(FILE);
    const game = atScore(table);
    const owls = teamAt(game, 0);
    const marked = table.apply(game, { type: "mark", q: "q1", teams: [owls], right: true });
    let later = table.move(marked, { type: "setSound", value: true });
    later = table.move(later, { type: "setTeamName", teamId: owls, name: "Night owls" });
    later = table.apply(later, { type: "seat", seat: 3, name: "Late", hero: "wizard", state: "in" });
    expect(onlineOf(later)?.undo).toEqual(onlineOf(marked)?.undo);
    const undone = table.apply(later, { type: "undoMark" });
    expect(sheetIn(undone, owls)).toEqual(sheetIn(game, owls));
    expect(undone.scores["r1"]?.[owls]).toBe(game.scores["r1"]?.[owls]);
    expect(sheetIn(undone, teamAt(undone, 2))).toEqual({ answers: {}, marks: {} });
  });
});

describe("a frozen set the game no longer waits for", () => {
  it("after 'Start the game again' is ignored: the new game's sheets stay empty and the question is asked again", () => {
    const table = tableOf(FILE);
    const open = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    const again = table.move(open, { type: "restart" });
    expect(again.index).toBe(0);
    const late = table.apply(again, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Lyon" } } });
    expect(late).toBe(again);
    const asked = goTo(table, late, "question", "q1");
    expect(onlineOf(asked)).toMatchObject({ phase: "open", open: { q: "q1", answered: [] } });
    expect(sheetIn(asked, teamAt(asked, 0)).locked).toBeUndefined();
  });

  it("for a question neither open nor on the screen is ignored", () => {
    const table = tableOf(FILE);
    const q2 = goTo(table, started(table, FILE, ["Owls"]), "question", "q2");
    expect(onlineOf(q2)?.open?.q).toBe("q2");
    expect(table.apply(q2, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Lyon" } } })).toBe(q2);
  });
});

describe("a move off the open question", () => {
  it("waits in any direction; the first move pressed runs once the room's answers come, and the game goes on from there", () => {
    const table = tableOf(FILE);
    const open = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    const held = table.move(table.move(open, { type: "back" }), { type: "next" });
    expect(held.index).toBe(open.index);
    expect(onlineOf(held)).toMatchObject({ phase: "locking", pending: { type: "back" } });
    const back = table.apply(held, { type: "frozen", q: "q1", by: {} });
    expect(back.index).toBe(open.index - 1);
    const forth = table.move(back, { type: "next" });
    expect(forth.index).toBe(open.index);
    expect(onlineOf(forth)?.phase).not.toBe("locking");
    expect(table.move(forth, { type: "next" }).index).toBe(open.index + 1);
  });

  it("a jump past it waits too, then lands on the next question, which the phones answer", () => {
    const table = tableOf(FILE);
    const open = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    const q2 = indexOf(open, "question", "q2");
    const held = table.move(open, { type: "jump", index: q2 });
    expect(held.index).toBe(open.index);
    expect(onlineOf(held)?.pending).toEqual({ type: "jump", index: q2 });
    const done = table.apply(held, { type: "frozen", q: "q1", by: { 1: { type: "open", text: "Paris" } } });
    expect(done.index).toBe(q2);
    expect(onlineOf(done)).toMatchObject({ phase: "open", open: { q: "q2" } });
    expect(sheetIn(done, teamAt(done, 0)).locked).toEqual(["q1"]);
  });

  it("only the move off it waits: a game one screen before its awaited question (left by a build before this rule) moves on", () => {
    const table = tableOf(FILE);
    const open = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    const online = onlineOf(open);
    if (online === undefined) throw new Error("not online");
    const before = withOnline(step(open, { type: "back" }, screenKinds, table.quiz), { ...online, phase: "locking" });
    const on = table.move(before, { type: "next" });
    expect(on.index).toBe(open.index);
    expect(onlineOf(on)).toMatchObject({ phase: "open", open: { q: "q1" } });
    expect(onlineOf(on)?.pending).toBeUndefined();
  });

  it("'Start the game again' does not wait: it ends the question", () => {
    const table = tableOf(FILE);
    const open = goTo(table, started(table, FILE, ["Owls"]), "question", "q1");
    const again = table.move(open, { type: "restart" });
    expect(again.index).toBe(0);
    expect(onlineOf(again)?.open).toBeUndefined();
    expect(onlineOf(again)?.pending).toBeUndefined();
  });
});

describe("Start", () => {
  /** A new game with the room open on its teams screen and phones in the lobby. */
  function lobby(table: Table, names: readonly string[]): GameState {
    let game = table.apply(onTeamsScreen(table, gameOf(FILE, 2)), { type: "opened", pin: "1", joinUrl: "u", lang: "en" });
    names.forEach((name, index) => { game = table.apply(game, { type: "seat", seat: index + 1, name, hero: "wizard", state: "in" }); });
    return game;
  }

  it("is not 'next' on the title: with nobody joined the host goes on to the teams screen", () => {
    const table = tableOf(FILE);
    const title = table.move(lobby(table, []), { type: "back" });
    expect(title.index).toBe(0);
    const teams = table.move(title, { type: "next" });
    expect(teams.index).toBe(1);
    expect(onlineOf(teams)?.phase).toBe("lobby");
  });

  it("is not 'next' on the title with phones joined: the teams screen first, then Start", () => {
    const table = tableOf(FILE);
    const title = table.move(lobby(table, ["Owls"]), { type: "back" });
    const teams = table.move(title, { type: "next" });
    expect(teams.teams).toEqual(title.teams);
    expect(onlineOf(teams)).toMatchObject({ phase: "lobby", lobby: [{ seat: 1, name: "Owls" }] });
    const play = table.move(teams, { type: "next" });
    expect(play.teams.map((team) => team.name)).toEqual(["Owls"]);
    expect(onlineOf(play)?.phase).not.toBe("lobby");
  });

  it("is never reached inside the quiz: a menu jump from the lobby is held, the game stays on the teams screen", () => {
    // Host-side review, finding 6 (was: the jump went through and the default teams played with the phones in the lobby).
    const table = tableOf(FILE);
    const waiting = lobby(table, ["Owls"]);
    const held = goTo(table, waiting, "question", "q1");
    expect(held.index).toBe(waiting.index);
    expect(held.teams).toEqual(waiting.teams);
    expect(onlineOf(held)).toMatchObject({ phase: "lobby", lobby: [{ seat: 1, name: "Owls" }], seats: {} });
    const play = table.move(held, { type: "next" });
    expect(play.teams.map((team) => team.name)).toEqual(["Owls"]);
    expect(onlineOf(play)?.phase).toBe("play");
  });
});

describe("'Start the game again' online (Moni 2026-12-16)", () => {
  it("'New game' drops the room from any screen, the podium and the lobby too: the teams stay, the points go", () => {
    const table = tableOf(FILE);
    const game = started(table, FILE, ["Owls"]);
    const podium = table.move(game, { type: "jump", index: game.screens.findIndex((each) => each.screen === "final") });
    const open = goTo(table, game, "question", "q1");
    const lobby = table.apply(onTeamsScreen(table, gameOf(FILE, 2)), { type: "opened", pin: "1", joinUrl: "u", lang: "en" });
    for (const before of [podium, open, lobby]) {
      expect(onlineOf(before)).toBeDefined();
      const fresh = table.move(before, { type: "restart", fresh: true });
      expect(fresh.index).toBe(0);
      expect(onlineOf(fresh)).toBeUndefined();
      expect(fresh.teams.map((team) => team.name)).toEqual(before.teams.map((team) => team.name));
      expect(fresh.scores).toEqual({});
    }
  });

  it("'Same teams' keeps the room and its phones, on the podium as before the end", () => {
    const table = tableOf(FILE);
    const game = started(table, FILE, ["Owls"]);
    const podium = table.move(game, { type: "jump", index: game.screens.findIndex((each) => each.screen === "final") });
    for (const before of [podium, goTo(table, game, "question", "q1")]) {
      const again = table.move(before, { type: "restart" });
      expect(again.index).toBe(0);
      expect(onlineOf(again)?.seats).toEqual(onlineOf(before)?.seats);
    }
  });
});
