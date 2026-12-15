// The bar's main button and the row of who has answered in an online game (online ARCHITECTURE §2 `face`; SPEC B6, O3;
// screens H2a, H2b, H3, H3b): Start off until a team joined, "Close the question" once every phone answered, the
// player's own face anywhere else; the row lists the teams with a phone, a late one too.
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { describe, expect, it } from "vitest";
import { HOST_WORDS, answeredModel, onlineFace, onlineOf } from "../src/host/index.ts";
import { gameOf } from "./quiz.ts";
import { FILE, goTo } from "./two-questions.ts";
import { type Table, onTeamsScreen, started, tableOf } from "./walk.ts";

const EN = HOST_WORDS.en;

/** Seat `seat`'s team id in a started game. */
function teamOf(state: GameState, seat: number): string {
  return Object.entries(onlineOf(state)?.seats ?? {}).find(([, each]) => each === seat)?.[0] ?? "";
}

/** Owls (seat 1) and Cats (seat 2) on q1, open on their phones. */
function onQ1(table: Table): GameState {
  return goTo(table, started(table, FILE, ["Owls", "Cats"]), "question", "q1");
}

describe("the bar's main button", () => {
  it("is the player's own for a game that is not online", () => {
    expect(onlineFace(gameOf(FILE, 2), EN)).toBeNull();
  });

  it("is Start in the lobby: off with nobody in, on once a team joined", () => {
    const table = tableOf(FILE);
    let game = table.apply(onTeamsScreen(table, gameOf(FILE, 2)), { type: "opened", pin: "123456", joinUrl: "u", lang: "en" });
    expect(onlineFace(game, EN)).toEqual({ icon: "play", text: EN.start, off: true });
    game = table.apply(game, { type: "seat", seat: 1, name: "Owls", hero: "wizard", state: "in" });
    expect(onlineFace(game, EN)).toEqual({ icon: "play", text: EN.start, off: false });
    expect(onlineFace({ ...game, curtain: { kind: "black" } }, EN)).toBeNull();
  });

  it("is the player's own while phones still answer, and Close the question once all did", () => {
    const table = tableOf(FILE);
    let game = onQ1(table);
    expect(onlineFace(game, EN)).toBeNull();
    game = table.apply(game, { type: "answered", q: "q1", seat: 1 });
    expect(onlineFace(game, EN)).toBeNull();
    game = table.apply(game, { type: "answered", q: "q1", seat: 2 });
    expect(onlineFace(game, EN)).toEqual({ icon: "check", text: EN.closeQuestion });
  });
});

describe("the row of who has answered", () => {
  it("is not there outside an open question", () => {
    const table = tableOf(FILE);
    expect(answeredModel(gameOf(FILE, 2))).toBeNull();
    expect(answeredModel(started(table, FILE, ["Owls"]))).toBeNull();
  });

  it("lights a team once its phone answered, and says when all did", () => {
    const table = tableOf(FILE);
    let game = onQ1(table);
    expect(answeredModel(game)).toMatchObject({ q: "q1", answered: 0, isAll: false });
    game = table.apply(game, { type: "answered", q: "q1", seat: 1 });
    const row = answeredModel(game);
    expect(row?.teams.map((team) => [team.name, team.isAnswered])).toEqual([["Owls", true], ["Cats", false]]);
    expect(row?.teams[0]?.id).toBe(teamOf(game, 1));
    expect(row).toMatchObject({ answered: 1, isAll: false });
    game = table.apply(game, { type: "answered", q: "q1", seat: 2 });
    expect(answeredModel(game)).toMatchObject({ answered: 2, isAll: true });
  });

  it("shows a team that joined late", () => {
    const table = tableOf(FILE);
    let game = onQ1(table);
    game = table.apply(game, { type: "seat", seat: 3, name: "Dogs", hero: "alien", state: "in" });
    expect(answeredModel(game)?.teams.map((team) => team.name)).toEqual(["Owls", "Cats", "Dogs"]);
  });
});
