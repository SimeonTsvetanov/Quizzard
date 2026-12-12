// @vitest-environment jsdom
// "Share result" on the final screen (audit E-05, 2026-12-12): the host's window only, where the page can share; text
// only — the quiz's name, the podium with points or "X of Y points" alone — and the app's address. The exported page
// shares with the device's sheet, else copies with a line that says so, else has no button.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameState } from "../src/game/state.ts";
import { pageShare } from "../src/page-share.ts";
import { startPlayer } from "../src/player.ts";
import type { ResultShare } from "../src/player-types.ts";
import { contextOf, type PlayEnv } from "../src/views/context.ts";
import { finalView, resultText } from "../src/views/final.ts";
import { newGame, quizFile } from "./helpers.ts";
import { soloFile, soloGame } from "./solo-quiz.ts";

class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); });
afterEach(() => { vi.unstubAllGlobals(); });

/** The game on its final screen with points for the teams. */
function finished(game: GameState, points: readonly number[]): GameState {
  const roundId = game.screens.find((screen) => screen.roundId !== undefined)?.roundId ?? "";
  const scores = { [roundId]: Object.fromEntries(game.teams.map((team, index) => [team.id, points[index] ?? 0])) };
  return { ...game, scores, index: game.screens.length - 1 };
}

const teamsEnv = (share?: (text: string) => void, lang = "en"): PlayEnv => {
  const file = quizFile([2, 1], 4);
  return createEnv({ file: { ...file, quiz: { ...file.quiz, language: lang } }, dispatch: () => undefined, share });
};

describe("the result as text", () => {
  it("with teams: the quiz's name, then the places on the podium with their points — the fourth is left out", () => {
    const text = resultText(teamsEnv(), finished(newGame([2, 1], 4), [5, 9, 7, 1]));
    expect(text).toBe("Final result of “Test quiz”:\n1. Team 2 — 9 points\n2. Team 3 — 7 points\n3. Team 1 — 5 points");
  });
  it("teams level on points share their place; a quiz with no name goes by its title screen's name", () => {
    const env = createEnv({ file: { ...quizFile([1], 2), quiz: { ...quizFile([1], 2).quiz, name: " " } }, dispatch: () => undefined });
    expect(resultText(env, finished(newGame([1], 2), [3, 3]))).toBe("Final result of “Quiz”:\n1. Team 1 — 3 points\n1. Team 2 — 3 points");
  });
  it("alone: the points out of all there were, in the quiz's language", () => {
    const env = createEnv({ file: soloFile(), dispatch: () => undefined });
    expect(resultText(env, { ...soloGame(), index: soloGame().screens.length - 1 })).toMatch(/^I scored 0 of \d+ points in “Alone”\.$/);
    const bg = createEnv({ file: { ...soloFile(), quiz: { ...soloFile().quiz, language: "bg" } }, dispatch: () => undefined });
    expect(resultText(bg, { ...soloGame(), index: soloGame().screens.length - 1 })).toMatch(/^Събрах 0 от \d+ точки в „Alone“\.$/);
    const de = createEnv({ file: { ...soloFile(), quiz: { ...soloFile().quiz, language: "de" } }, dispatch: () => undefined });
    expect(resultText(de, { ...soloGame(), index: soloGame().screens.length - 1 })).toMatch(/^Ich habe 0 von \d+ Punkten in „Alone“ erreicht\.$/);
  });
});

describe("the button", () => {
  const draw = (env: PlayEnv, state: GameState, canEdit: boolean) => finalView.stage(contextOf(env, state, { canEdit, clock: null, isLive: true }));

  it("is on the host's stage where the page can share, and shares the result as it is when pressed", () => {
    const shared: string[] = [];
    const env = teamsEnv((text) => { shared.push(text); });
    const game = finished(newGame([2, 1], 4), [1, 2, 3, 4]);
    const drawn = draw(env, game, true);
    const button = drawn.element.querySelector<HTMLButtonElement>("[data-final-share]");
    expect(button?.getAttribute("aria-label")).toBe("Share result");
    expect(button?.closest(".qp-final-foot")).not.toBeNull(); // on the final view, not in the bar
    drawn.sync?.(finished(game, [9, 2, 3, 4]));
    button?.click();
    expect(shared).toEqual([resultText(env, finished(game, [9, 2, 3, 4]))]);
  });
  it("is not on what the room sees, nor where the page cannot share", () => {
    const game = finished(newGame(), [1, 2, 3]);
    expect(draw(teamsEnv(() => undefined), game, false).element.querySelector("[data-final-share]")).toBeNull();
    expect(draw(teamsEnv(), game, true).element.querySelector("[data-final-share]")).toBeNull();
    expect(finalView.panel?.(contextOf(teamsEnv(), game, { canEdit: true, clock: null }))).toBeNull();
  });
  it("is in the host panel while the room's window is open, in bg and de too", () => {
    const game = finished(newGame([2, 1], 4), [1, 2, 3, 4]);
    for (const [lang, label] of [["en", "Share result"], ["bg", "Сподели резултата"], ["de", "Ergebnis teilen"]] as const) {
      const panel = finalView.panel?.(contextOf(teamsEnv(() => undefined, lang), game, { canEdit: true, clock: null }));
      expect(panel?.element.querySelector("[data-final-share]")?.getAttribute("aria-label")).toBe(label);
    }
  });
  it("comes from the player's own option: the app's share gets the quiz's name, the text and Quizmage's address", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const shared: ResultShare[] = [];
    const player = startPlayer({ root, file: quizFile([1], 2), share: (data) => { shared.push(data); } });
    player.dispatch({ type: "jump", index: player.getState().screens.length - 1 });
    root.querySelector<HTMLButtonElement>("[data-final-share]")?.click();
    expect(shared.map(({ title, url }) => ({ title, url }))).toEqual([{ title: "Test quiz", url: "https://quizmage.com/" }]);
    expect(shared[0]?.text).toMatch(/^Final result of “Test quiz”:\n1\. Team/);
    player.destroy();
    root.remove();
  });
});

describe("the exported page's share", () => {
  const data: ResultShare = { title: "Test quiz", text: "I scored 3 of 5 points in “Test quiz”.", url: "https://quizmage.com/" };
  const root = (): HTMLElement => Object.assign(document.createElement("div"), { lang: "de" });

  it("hands the device's share sheet the text; closing the sheet says nothing", async () => {
    const share = vi.fn(() => Promise.reject(new DOMException("closed", "AbortError")));
    vi.stubGlobal("navigator", { share, clipboard: { writeText: vi.fn(() => Promise.resolve()) } });
    const notify = vi.fn();
    pageShare(root(), notify)?.(data);
    await Promise.resolve();
    await Promise.resolve();
    expect(share).toHaveBeenCalledWith(data);
    expect(notify).not.toHaveBeenCalled();
  });
  it("without a sheet copies the text and the address, and says so in the player's language", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const notify = vi.fn();
    pageShare(root(), notify)?.(data);
    await vi.waitFor(() => { expect(notify).toHaveBeenCalledWith("Ergebnis kopiert"); });
    expect(writeText).toHaveBeenCalledWith(`${data.text}\nhttps://quizmage.com/`);
  });
  it("a sheet that refuses falls back to the clipboard; a clipboard that refuses says so", async () => {
    const writeText = vi.fn(() => Promise.reject(new Error("denied")));
    vi.stubGlobal("navigator", { share: () => Promise.reject(new DOMException("no", "NotAllowedError")), clipboard: { writeText } });
    const notify = vi.fn();
    pageShare(root(), notify)?.(data);
    await vi.waitFor(() => { expect(notify).toHaveBeenCalledWith("Kopieren fehlgeschlagen"); });
  });
  it("with neither there is nothing to share with: no button", () => {
    vi.stubGlobal("navigator", {});
    expect(pageShare(root(), () => undefined)).toBeUndefined();
  });
});
