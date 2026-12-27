// @vitest-environment jsdom
// The line over the host's bar while an open round waits to be closed (docs/online/EARLIER-ANSWERS.md E3): only then, on
// the page before its words come, and gone with the player.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h } from "@simeonts/quizzard-quiz-player/kit";
import { HOST_WORDS } from "../src/host/index.ts";
import { watchRoundEnd } from "../src/host/views/round-note.ts";
import { quizOf } from "./quiz.ts";
import { RoundGame, written } from "./round-game.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

const note = (): HTMLElement | null => document.querySelector("[data-round-note]");

/** The host's window with its bar, and a game on the only question of its round. */
async function onLast(): Promise<{ readonly game: RoundGame; readonly stop: () => void }> {
  document.body.append(h("div", { class: "qp-player", "data-role": "host" }, h("div", { class: "qp-bar" })));
  const game = await RoundGame.open([written("a", 1)], 1);
  game.goTo("question", "aq1");
  return { game, stop: watchRoundEnd(game.player, quizOf(game.file), HOST_WORDS.en) };
}

describe("the line over the bar at a round's end", () => {
  it("is silent while the time runs, says the teams can still change once it is up, and is silent again after Next", async () => {
    const { game, stop } = await onLast();
    expect(note()?.getAttribute("role")).toBe("status");
    expect(note()?.textContent).toBe("");
    game.timeUp();
    expect(note()?.textContent).toBe(HOST_WORDS.en.stillOpen);
    game.next();
    expect(note()?.textContent).toBe("");
    stop();
    expect(note()).toBeNull();
  });

  it("is said with time left too, once every team has answered the last question", async () => {
    const { game, stop } = await onLast();
    game.phone(0).type("aq1", "one");
    game.settle();
    expect(game.state.timer.leftMs).toBeGreaterThan(0);
    expect(note()?.textContent).toBe(HOST_WORDS.en.stillOpen);
    stop();
  });

  it("is not drawn where the page has no host's bar", async () => {
    const { game } = await onLast();
    document.body.replaceChildren();
    expect(() => { watchRoundEnd(game.player, quizOf(game.file), HOST_WORDS.en)(); }).not.toThrow();
    expect(note()).toBeNull();
  });
});
