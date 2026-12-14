// @vitest-environment jsdom
// "Share result" on the final screen (audit E-05, 2026-12-12; the text's look Moni 2026-12-14): the host's window only,
// where the page can share; text only — the quiz's name once, every team with its medal or place, or "X of Y points"
// alone — and the app's address on its own last line, handed over with no title or link beside it. The exported page
// shares with the device's sheet, else copies with a line that says so, else has no button.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { pageShare } from "../src/page-share.ts";
import { startPlayer } from "../src/player.ts";
import { contextOf, type PlayEnv } from "../src/views/context.ts";
import { finalView, resultText } from "../src/views/final.ts";
import { newGame, quizFile, tiebreakFile, tiebreakGame, tiebreakQuestion } from "./helpers.ts";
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

/** The closing lines of every shared result, in English. */
const END = "\n\n🧙 Played with Quizmage\nhttps://quizmage.com/";

/** A frozen game of {@link tiebreakFile} whose first two teams are level and the first won the tiebreak's first question. */
function shootoutWon(): GameState {
  const game = tiebreakGame([1], [tiebreakQuestion(1, 1989)], 3);
  const moves: GameAction[] = [
    { type: "setScore", roundId: "r1", teamId: "t1", value: 5 }, { type: "setScore", roundId: "r1", teamId: "t2", value: 5 }, { type: "setScore", roundId: "r1", teamId: "t3", value: 2 },
    { type: "shootMark", questionId: "tb1", teamId: "t1", value: 1990 }, { type: "shootMark", questionId: "tb1", teamId: "t2", value: 2000 },
  ];
  return moves.reduce((state, action) => step(state, action), game);
}

describe("the result as text (Moni 2026-12-14)", () => {
  it("with teams: the quiz's name once in the heading, every team with its medal or place, the link alone on the last line", () => {
    const text = resultText(teamsEnv(), finished(newGame([2, 1], 4), [5, 9, 7, 1]));
    expect(text).toBe(`🏆 “Test quiz” — final result\n\n🥇 Team 2 — 9 points\n🥈 Team 3 — 7 points\n🥉 Team 1 — 5 points\n4. Team 4 — 1 point${END}`);
  });
  it("in Bulgarian and German, in their own quotes and plurals", () => {
    const game = finished(newGame([2, 1], 2), [2, 1]);
    expect(resultText(teamsEnv(undefined, "bg"), game)).toBe("🏆 „Test quiz“ — крайно класиране\n\n🥇 Team 1 — 2 точки\n🥈 Team 2 — 1 точка\n\n🧙 Изиграно с Quizmage\nhttps://quizmage.com/bg/");
    expect(resultText(teamsEnv(undefined, "de"), game)).toBe("🏆 „Test quiz“ — Endergebnis\n\n🥇 Team 1 — 2 Punkte\n🥈 Team 2 — 1 Punkt\n\n🧙 Gespielt mit Quizmage\nhttps://quizmage.com/de/");
  });
  it("teams level on points share their place and medal; a quiz with no name goes by its title screen's name", () => {
    const env = createEnv({ file: { ...quizFile([1], 3), quiz: { ...quizFile([1], 3).quiz, name: " " } }, dispatch: () => undefined });
    expect(resultText(env, finished(newGame([1], 3), [3, 3, 1]))).toBe(`🏆 “Quiz” — final result\n\n🥇 Team 1 — 3 points\n🥇 Team 2 — 3 points\n🥉 Team 3 — 1 point${END}`);
  });
  it("a winner the host named after a tie: the final screen's order and its words under the standings", () => {
    const game = { ...finished(newGame([1], 2), [3, 3]), winner: "t2" };
    expect(resultText(teamsEnv(), game)).toBe(`🏆 “Test quiz” — final result\n\n🥇 Team 2 — 3 points\n🥈 Team 1 — 3 points\n👑 Named the winner after a tie: Team 2${END}`);
  });
  it("a winner of the tiebreak questions: the shootout's order and the final screen's words", () => {
    const env = createEnv({ file: tiebreakFile([1], [tiebreakQuestion(1, 1989)], 3), dispatch: () => undefined });
    expect(resultText(env, shootoutWon())).toBe(`🏆 “Test quiz” — final result\n\n🥇 Team 1 — 5 points\n🥈 Team 2 — 5 points\n🥉 Team 3 — 2 points\n⚡ Team 1 win the tiebreak!${END}`);
  });
  it("nobody scored: the final screen's words instead of the standings", () => {
    expect(resultText(teamsEnv(), finished(newGame([2, 1], 4), [0, 0, 0, 0]))).toBe(`🏆 “Test quiz” — final result\n\n😅 Nobody scored this time${END}`);
  });
  it("twelve teams with 40-character names: all listed, every name whole", () => {
    const name = (n: number): string => `${String(n).padStart(2, "0")} The Quite Remarkably Long Team Name!!`;
    const game = finished(newGame([1], 12), Array.from({ length: 12 }, (_, index) => 12 - index));
    const named = { ...game, teams: game.teams.map((team, index) => ({ ...team, name: name(index + 1) })) };
    const lines = resultText(teamsEnv(), named).split("\n");
    expect(name(1)).toHaveLength(40);
    expect(lines.slice(2, 14)).toEqual(Array.from({ length: 12 }, (_, index) => `${["🥇", "🥈", "🥉"][index] ?? `${String(index + 1)}.`} ${name(index + 1)} — ${String(12 - index)} ${index === 11 ? "point" : "points"}`));
  });
  it("a quiz or team name with line breaks or control characters keeps to its one line", () => {
    const file = quizFile([1], 3);
    const env = createEnv({ file: { ...file, quiz: { ...file.quiz, name: " Pub\nnight quiz " } }, dispatch: () => undefined });
    const game = { ...finished(newGame([1], 3), [3, 3, 1]), winner: "t1" };
    const names = ["Night\r\nOwls", "\tBears\u0000\u0085", "Fo xes"];
    const named = { ...game, teams: game.teams.map((team, index) => ({ ...team, name: names[index] ?? "" })) };
    expect(resultText(env, named)).toBe(`🏆 “Pub night quiz” — final result\n\n🥇 Night Owls — 3 points\n🥈 Bears — 3 points\n🥉 Fo xes — 1 point\n👑 Named the winner after a tie: Night Owls${END}`);
  });
  it("an emptied team name goes by its number, in the text and on the final screen alike", () => {
    const game = { ...finished(newGame([1], 3), [3, 9, 9]), winner: "t2" };
    const named = { ...game, teams: game.teams.map((team) => (team.id === "t2" ? { ...team, name: " \n" } : team)) };
    expect(resultText(teamsEnv(), named)).toBe(`🏆 “Test quiz” — final result\n\n🥇 Team 2 — 9 points\n🥈 Team 3 — 9 points\n🥉 Team 1 — 3 points\n👑 Named the winner after a tie: Team 2${END}`);
    const drawn = finalView.stage(contextOf(teamsEnv(), named, { canEdit: true, clock: null, isLive: true }));
    expect([...drawn.element.querySelectorAll(".qp-podium-name")].map((element) => element.textContent)).toEqual(["Team 2", "Team 3", "Team 1"]);
    expect(drawn.element.querySelector("[data-final-tie]")?.textContent).toBe("Named the winner after a tie: Team 2");
  });
  it("alone: one proud line with the final screen's result, in the quiz's language", () => {
    const last = { ...soloGame(), index: soloGame().screens.length - 1 };
    const env = createEnv({ file: soloFile(), dispatch: () => undefined });
    expect(resultText(env, last)).toMatch(/^🎯 I scored 0 of \d+ points in “Alone”!\n\n🧙 Played with Quizmage\nhttps:\/\/quizmage\.com\/$/);
    const bg = createEnv({ file: { ...soloFile(), quiz: { ...soloFile().quiz, language: "bg" } }, dispatch: () => undefined });
    expect(resultText(bg, last)).toMatch(/^🎯 Събрах 0 от \d+ точки в „Alone“!\n\n🧙 Изиграно с Quizmage\n/);
    const de = createEnv({ file: { ...soloFile(), quiz: { ...soloFile().quiz, language: "de" } }, dispatch: () => undefined });
    expect(resultText(de, last)).toMatch(/^🎯 Ich habe 0 von \d+ Punkten in „Alone“ erreicht!\n\n🧙 Gespielt mit Quizmage\n/);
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
  it("comes from the player's own option: the text alone, with no title or link beside it", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const shared: string[] = [];
    const player = startPlayer({ root, file: quizFile([1], 2), share: (text) => { shared.push(text); } });
    player.dispatch({ type: "jump", index: player.getState().screens.length - 1 });
    root.querySelector<HTMLButtonElement>("[data-final-share]")?.click();
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatch(/^🏆 “Test quiz” — final result\n\n😅 Nobody scored this time\n\n🧙 Played with Quizmage\nhttps:\/\/quizmage\.com\/$/);
    player.destroy();
    root.remove();
  });
});

describe("the exported page's share", () => {
  const data = "🎯 I scored 3 of 5 points in “Test quiz”!\n\n🧙 Played with Quizmage\nhttps://quizmage.com/";
  const root = (): HTMLElement => Object.assign(document.createElement("div"), { lang: "de" });

  it("hands the device's share sheet the text alone — no title, no link beside it; closing the sheet says nothing", async () => {
    const share = vi.fn(() => Promise.reject(new DOMException("closed", "AbortError")));
    vi.stubGlobal("navigator", { share, clipboard: { writeText: vi.fn(() => Promise.resolve()) } });
    const notify = vi.fn();
    pageShare(root(), notify)?.(data);
    await Promise.resolve();
    await Promise.resolve();
    expect(share).toHaveBeenCalledWith({ text: data });
    expect(notify).not.toHaveBeenCalled();
  });
  it("without a sheet copies the same text (its last line is the address), and says so in the player's language", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const notify = vi.fn();
    pageShare(root(), notify)?.(data);
    await vi.waitFor(() => { expect(notify).toHaveBeenCalledWith("Ergebnis kopiert"); });
    expect(writeText).toHaveBeenCalledWith(data);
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
