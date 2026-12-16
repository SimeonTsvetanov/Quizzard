// A move off the teams screen while the room waits for its teams (code review of the host side, finding 6): a jump from
// the menu, "Start the game again" or the timer would leave the lobby with the default teams playing and the phones still
// in it — held, with the lobby's hint saying why; Start stays the way on (on the teams screen only, DECISIONS
// 2026-12-15), and a game left in the lobby elsewhere (an older save) may still go back to the teams screen.
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { describe, expect, it } from "vitest";
import { hostWords, lobbyModel, onlineOf, withOnline } from "../src/host/index.ts";
import { FILE, indexOf } from "./two-questions.ts";
import { gameOf } from "./quiz.ts";
import { onTeamsScreen, tableOf } from "./walk.ts";

const table = tableOf(FILE);
const EN = hostWords("en");

/** A room open on the teams screen of a game of two default teams, with Owls (seat 1) in its lobby. */
function inLobby(): GameState {
  const opened = table.apply(onTeamsScreen(table, gameOf(FILE, 2)), { type: "opened", pin: "123456", joinUrl: "https://example.test/join#123456", lang: "en" });
  return table.apply(opened, { type: "seat", seat: 1, name: "Owls", hero: "wizard", state: "in" });
}

describe("moves while the room waits for its teams", () => {
  it("holds a jump from the menu and 'Start the game again': the game stays in the lobby, and the hint says why", () => {
    const game = inLobby();
    expect(lobbyModel(onlineOf(game) ?? never(), EN, game).hint).toBe(EN.teamsHint);
    for (const action of [{ type: "jump", index: indexOf(game, "question", "q1") }, { type: "restart" }] as const) {
      const after = table.move(game, action);
      expect(after.index).toBe(game.index);
      expect(after.teams).toBe(game.teams);
      expect(onlineOf(after)?.phase).toBe("lobby");
      expect(lobbyModel(onlineOf(after) ?? never(), EN, after).hint).toBe(EN.startFirst);
    }
  });

  it("keeps Start as the way on: the phones' teams play", () => {
    const started = table.move(inLobby(), { type: "next" });
    expect(onlineOf(started)?.phase).toBe("play");
    expect(started.teams.map((team) => team.name)).toEqual(["Owls"]);
  });

  it("lets a game left in the lobby on another screen go back to the teams screen, and nowhere else", () => {
    const game = inLobby();
    const elsewhere: GameState = withOnline({ ...game, index: indexOf(game, "question", "q1") }, onlineOf(game));
    expect(table.move(elsewhere, { type: "next" }).index).toBe(elsewhere.index);
    expect(table.move(elsewhere, { type: "jump", index: indexOf(game, "teams") }).index).toBe(indexOf(game, "teams"));
  });
});

/** For a value the test made sure of. */
function never(): never {
  throw new Error("not online");
}
