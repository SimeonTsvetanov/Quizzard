// The lobby (online SPEC O1, O2, B7; screens H2a, H2b): what it shows for no team, one and thirteen, a 40-character name,
// the PIN in two groups, the address as typed, what closing the room says — and the host's rename and remove there,
// which Start and a late frame of a removed seat respect.
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { MAX_SEATS, NAME_MAX } from "@simeonts/quizzard-quiz-online-core";
import { describe, expect, it } from "vitest";
import { HOST_WORDS, type Online, closeText, lobbyModel, onlineOf, pinGroups, typedAddress } from "../src/host/index.ts";
import { gameOf } from "./quiz.ts";
import { FILE } from "./two-questions.ts";
import { type Table, onTeamsScreen, tableOf } from "./walk.ts";

const BG = HOST_WORDS.bg;
const LONG = "Ж".repeat(NAME_MAX);

/** A room opened on the teams screen, with `names` joined in this order. */
function lobbyWith(table: Table, names: readonly string[]): GameState {
  let game = table.apply(onTeamsScreen(table, gameOf(FILE, 2)), { type: "opened", pin: "482913", joinUrl: "https://quizmage.com/join#482913", lang: "bg" });
  names.forEach((name, index) => { game = table.apply(game, { type: "seat", seat: index + 1, name, hero: "wizard", state: "in" }); });
  return game;
}

/** The online part of a game that must be online. */
function online(state: GameState): Online {
  const part = onlineOf(state);
  if (part === undefined) throw new Error("not online");
  return part;
}

describe("the lobby's model", () => {
  it("with no team: the count at 0, Start off and the hint on how to start", () => {
    const model = lobbyModel(online(lobbyWith(tableOf(FILE), [])), BG);
    expect(model).toMatchObject({ rows: [], count: `0 от ${String(MAX_SEATS)} отбора`, canStart: false, hint: BG.startHint });
  });

  it("with one team: its row, place and colour; Start on and the hint on rename and remove", () => {
    const model = lobbyModel(online(lobbyWith(tableOf(FILE), ["Сови"])), BG);
    expect(model.rows).toEqual([{ seat: 1, name: "Сови", hero: "wizard", colour: 0, n: 1 }]);
    expect(model).toMatchObject({ count: `1 от ${String(MAX_SEATS)} отбора`, canStart: true, hint: BG.teamsHint });
  });

  it("with thirteen teams, each with a 40-character name kept whole and a colour of its own, and a fourteenth phone left out", () => {
    const names = Array.from({ length: MAX_SEATS + 1 }, (_unused, index) => `${String(index + 1).padStart(2, "0")}${LONG}`.slice(0, NAME_MAX));
    const model = lobbyModel(online(lobbyWith(tableOf(FILE), names)), BG);
    expect(model.rows).toHaveLength(MAX_SEATS);
    expect(model.rows.map((row) => row.name)).toEqual(names.slice(0, MAX_SEATS));
    expect(model.rows.every((row) => row.name.length === NAME_MAX)).toBe(true);
    expect(model.rows.map((row) => row.colour)).toEqual(Array.from({ length: 13 }, (_unused, index) => index));
    expect(model.count).toBe(`${String(MAX_SEATS)} от ${String(MAX_SEATS)} отбора`);
  });

  it("shows the PIN in two groups, says it digit by digit, and types the address without scheme or PIN", () => {
    const model = lobbyModel(online(lobbyWith(tableOf(FILE), [])), BG);
    expect([model.pin, model.address]).toEqual(["482 913", "quizmage.com/join"]);
    expect(model.pinSpoken).toContain("4 8 2 9 1 3");
    expect(pinGroups("12345")).toBe("12345");
    expect(typedAddress("http://localhost:8787/join?x=1#123456")).toBe("localhost:8787/join");
  });

  it("says what closing the room does for no team, one and several", () => {
    expect(closeText(0, BG)).toBe(BG.closeNone);
    expect(closeText(1, BG)).toBe(BG.closeOne);
    expect(closeText(5, BG)).toBe("5 отбора са вътре. Телефоните им ще покажат, че стаята е затворена, а имената им се изтриват.");
  });
});

describe("the host's rename and remove in the lobby", () => {
  it("renames a team, cut to the room's limit; a blank, unchanged or unknown seat changes nothing", () => {
    const table = tableOf(FILE);
    const game = lobbyWith(table, ["Owls", "Cats"]);
    const renamed = table.apply(game, { type: "lobbyName", seat: 2, name: `${LONG}more` });
    expect(online(renamed).lobby.map((entry) => entry.name)).toEqual(["Owls", LONG]);
    for (const name of ["   ", "Owls"]) expect(table.apply(game, { type: "lobbyName", seat: 1, name })).toBe(game);
    expect(table.apply(game, { type: "lobbyName", seat: 9, name: "Dogs" })).toBe(game);
  });

  it("removes a team for good: a late frame of its seat does not bring it back, and Start leaves it out", () => {
    const table = tableOf(FILE);
    let game = table.apply(lobbyWith(table, ["Owls", "Cats"]), { type: "lobbyRemove", seat: 1 });
    expect(online(game)).toMatchObject({ lobby: [{ seat: 2, name: "Cats" }], removed: [1] });
    expect(table.apply(game, { type: "lobbyRemove", seat: 1 })).toBe(game);
    game = table.apply(game, { type: "seat", seat: 1, name: "Owls", hero: "wizard", state: "in" });
    expect(online(game).lobby.map((entry) => entry.seat)).toEqual([2]);
    game = table.move(game, { type: "next" });
    expect(game.teams.map((team) => team.name)).toEqual(["Cats"]);
    expect(online(game)).toMatchObject({ phase: "play" });
    // Kept after Start (host-side review, finding 4): the room may list the seat as in until it took the removal.
    expect(online(game).removed).toEqual([1]);
    game = table.apply(game, { type: "seat", seat: 1, name: "Owls", hero: "wizard", state: "in" });
    expect(game.teams.map((team) => team.name)).toEqual(["Cats"]);
  });

  it("keeps each team in the colour the lobby showed it in once Start is pressed", () => {
    const table = tableOf(FILE);
    const lobby = lobbyWith(table, ["Owls", "Cats", "Dogs"]);
    const started = table.move(lobby, { type: "next" });
    expect(started.teams.map((team) => team.colour)).toEqual(lobbyModel(online(lobby), BG).rows.map((row) => row.colour));
  });

  it("changes nothing outside the lobby", () => {
    const table = tableOf(FILE);
    const started = table.move(lobbyWith(table, ["Owls"]), { type: "next" });
    expect(table.apply(started, { type: "lobbyName", seat: 1, name: "Dogs" })).toBe(started);
    expect(table.apply(started, { type: "lobbyRemove", seat: 1 })).toBe(started);
  });
});
