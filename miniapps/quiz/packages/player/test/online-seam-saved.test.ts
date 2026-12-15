// @vitest-environment jsdom
// The extension's saved part at the edges of the player's own save (online ARCHITECTURE §2, review of ON-04): a save the
// player cannot read gives the new game, which never gets a saved online part grafted on; and an extension whose `write`
// throws loses only its own part — the player's fields are still saved.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerExtension } from "../src/extension.ts";
import { toSaved } from "../src/game/save.ts";
import { soloQuiz } from "../src/game/solo.ts";
import type { GameState } from "../src/game/state.ts";
import { createPlayer } from "../src/play.ts";
import { firstGame } from "../src/player-solo.ts";
import type { GameStorage } from "../src/player-types.ts";
import { newGame, quizFile } from "./helpers.ts";

class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
const stops: (() => void)[] = [];
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  // jsdom has no font loading; a question's slide listens for it (render/fit.ts).
  if (!("fonts" in document)) Object.defineProperty(document, "fonts", { value: new EventTarget(), configurable: true });
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.unstubAllGlobals();
});

const SOLO = soloQuiz(quizFile([2, 1]).quiz, "en");

/** A fake extension whose saved part writes `online` and reads it back as a mark on the game, counting its reads. */
function readingExtension(): { readonly extension: PlayerExtension; readonly reads: unknown[] } {
  const reads: unknown[] = [];
  const extension: PlayerExtension = {
    saved: {
      write: () => ({ online: { v: 1 } }),
      read: (state, saved) => {
        reads.push(saved);
        return { ...state, online: { v: 1, grafted: true } };
      },
    },
  };
  return { extension, reads };
}

describe("a save the player cannot read", () => {
  const good = (): Record<string, unknown> => ({ ...toSaved({ ...newGame(), index: 2 }), online: { v: 1 } });
  const broken: readonly [string, () => unknown][] = [
    ["another version", () => ({ ...good(), v: 99 })],
    ["teams that are no list", () => ({ ...good(), teams: "Owls" })],
    ["no teams", () => ({ ...good(), teams: [] })],
    ["nothing at all", () => null],
  ];

  it.each(broken)("%s: the new game, never the extension's saved part read onto it", (_name, saved) => {
    const fresh: GameState = newGame();
    const { extension, reads } = readingExtension();
    const game = firstGame(fresh, saved, SOLO, { extension });
    expect(game).toBe(fresh);
    expect(game.online).toBeUndefined();
    expect(reads).toEqual([]);
  });

  it("a save it reads still gets the extension's part back", () => {
    const { extension, reads } = readingExtension();
    const game = firstGame(newGame(), good, SOLO, { extension });
    expect(game.index).toBe(2);
    expect(game.online).toEqual({ v: 1, grafted: true });
    expect(reads).toHaveLength(1);
  });
});

describe("an extension whose saved part throws", () => {
  /** Storage in memory: the last value saved. */
  function memory(): GameStorage & { readonly value: unknown } {
    let value: unknown = null;
    return { get value() { return value; }, load: () => value, save: (next) => { value = next; } };
  }

  it("loses only its own part: the player's fields are saved after every move", () => {
    const storage = memory();
    const extension: PlayerExtension = {
      saved: {
        write: () => { throw new Error("broken extension"); },
        read: (state) => state,
      },
    };
    const root = document.createElement("div");
    document.body.append(root);
    const player = createPlayer({ root, file: quizFile([2, 1]), storage, extension });
    stops.push(() => { player.destroy(); root.remove(); });
    player.dispatch({ type: "next" });
    expect(player.getState().index).toBe(1);
    expect(storage.value).toEqual(toSaved(player.getState()));
  });
});
