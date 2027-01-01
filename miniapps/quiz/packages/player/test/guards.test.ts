// @vitest-environment jsdom
// The moves that lose something (ui/guards.ts) and the Undo strip (ui/undo.ts): a team with points
// is removed only after "Remove", starting again asks when there are points and can be undone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { guarded, pointsAtStake } from "../src/ui/guards.ts";
import { askToLeave, leaveByBack } from "../src/ui/leave.ts";
import { UNDO_MS, createUndoStrip } from "../src/ui/undo.ts";
import { at, newGame, quizFile, screenNames, tiebreakGame, tiebreakQuestion } from "./helpers.ts";

/** A tiny player: the reducer, a root in the page and the guarded dispatch. */
function setup(start: GameState = newGame()): { root: HTMLElement; state: () => GameState; dispatch: (action: GameAction) => void; strip: ReturnType<typeof createUndoStrip> } {
  let state = start;
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  const strip = createUndoStrip("Undo");
  root.append(strip.element);
  const env = createEnv({ file: quizFile([2, 1]), dispatch: () => undefined });
  const dispatch = guarded({ root, env, undo: strip, getState: () => state, move: (action) => { state = step(state, action); }, replace: (next) => { state = next; } });
  return { root, state: () => state, dispatch, strip };
}

const scored = (): GameState => step(newGame(), { type: "setScore", roundId: "r1", teamId: "t2", value: 3 });
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

beforeEach(() => {
  // jsdom has no top layer: a modal dialog is "open" and nothing more.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => { vi.useRealTimers(); });

describe("pointsAtStake", () => {
  it("adds every team's points and counts the teams that have any", () => {
    expect(pointsAtStake(newGame())).toEqual({ points: 0, teams: 0 });
    const game = step(step(scored(), { type: "setScore", roundId: "r2", teamId: "t2", value: 1 }), { type: "setScore", roundId: "r1", teamId: "t1", value: 2 });
    expect(pointsAtStake(game)).toEqual({ points: 6, teams: 2 });
  });
});

describe("guarded dispatch", () => {
  it("lets every ordinary move through and removes a team without points at once", () => {
    const player = setup();
    player.dispatch({ type: "next" });
    expect(player.state().index).toBe(1);
    player.dispatch({ type: "removeTeam", teamId: "t3" });
    expect(player.state().teams.map((team) => team.id)).toEqual(["t1", "t2"]);
    expect(player.root.querySelector("dialog")).toBeNull();
  });

  it("asks before removing a team that has points: Cancel keeps it, Remove removes it", async () => {
    const player = setup(scored());
    player.dispatch({ type: "removeTeam", teamId: "t2" });
    const dialog = player.root.querySelector("dialog");
    expect(dialog?.textContent).toContain("Remove Team 2?");
    expect(dialog?.textContent).toContain("Its 3 points in 1 round will be lost.");
    expect(document.activeElement?.getAttribute("data-confirm")).toBe("cancel");
    dialog?.querySelector<HTMLElement>('[data-confirm="cancel"]')?.click();
    await settle();
    expect(player.state().teams).toHaveLength(3);
    player.dispatch({ type: "removeTeam", teamId: "t2" });
    player.root.querySelector<HTMLElement>('[data-confirm="ok"]')?.click();
    await settle();
    expect(player.state().teams.map((team) => team.id)).toEqual(["t1", "t3"]);
    expect(player.root.querySelector("dialog")).toBeNull();
  });

  it("\"Play alone\" asks when a team it removes has points (SOLO-SPEC S1); without points it plays alone at once", async () => {
    const player = setup(step(scored(), { type: "next" }));
    player.dispatch({ type: "playAlone" });
    const dialog = player.root.querySelector("dialog");
    expect(dialog?.querySelector("h2")?.textContent).toBe("Keep only one team?");
    expect(dialog?.textContent).toContain("The other 2 teams and their 3 points will be removed.");
    expect([...(dialog?.querySelectorAll("button") ?? [])].map((button) => button.textContent)).toEqual(["Cancel", "Play alone"]);
    dialog?.querySelector<HTMLElement>('[data-confirm="cancel"]')?.click();
    await settle();
    expect(player.state().teams).toHaveLength(3);
    player.dispatch({ type: "playAlone" });
    player.root.querySelector<HTMLElement>('[data-confirm="ok"]')?.click();
    await settle();
    expect(player.state().teams.map((team) => team.id)).toEqual(["t1"]);
    // Points of the team that stays are not lost: nothing to ask.
    const own = setup(step(step(newGame(), { type: "setScore", roundId: "r1", teamId: "t1", value: 3 }), { type: "next" }));
    own.dispatch({ type: "playAlone" });
    expect([own.root.querySelector("dialog"), own.state().teams.length]).toEqual([null, 1]);
  });

  it("\"Play alone\" counts the teams it removes, in English and Bulgarian (code review 2026-12-08)", () => {
    const two = step(step(newGame([2, 1], 2), { type: "setScore", roundId: "r1", teamId: "t2", value: 3 }), { type: "next" });
    const player = setup(two);
    player.dispatch({ type: "playAlone" });
    expect(player.root.querySelector("dialog")?.textContent).toContain("The other team and its 3 points will be removed.");
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    const file = quizFile([2, 1]);
    const env = createEnv({ file: { ...file, quiz: { ...file.quiz, language: "bg" } }, dispatch: () => undefined });
    guarded({ root, env, undo: createUndoStrip("Undo"), getState: () => two, move: () => undefined, replace: () => undefined })({ type: "playAlone" });
    expect(root.querySelector("dialog h2")?.textContent).toBe("Да остане ли само един отбор?");
    expect(root.querySelector("dialog")?.textContent).toContain("Другият отбор и неговите 3 точки ще бъдат премахнати.");
  });

  it("starting again with points asks with the numbers, then offers Undo that brings the whole game back", async () => {
    const before = step(scored(), { type: "next" });
    const player = setup(before);
    player.dispatch({ type: "restart" });
    expect(player.root.querySelector("dialog")?.textContent).toContain("This clears 3 points of 1 team");
    player.root.querySelector<HTMLElement>('[data-confirm="ok"]')?.click();
    await settle();
    expect(player.state().index).toBe(0);
    expect(pointsAtStake(player.state()).points).toBe(0);
    expect(player.strip.element.hidden).toBe(false);
    expect(player.strip.element.textContent).toContain("Scores cleared");
    player.strip.element.querySelector<HTMLElement>("[data-undo]")?.click();
    expect(player.state()).toBe(before);
    expect(player.strip.element.hidden).toBe(true);
  });

  it("starting again online always asks, between the same teams (Undo as alone) and a new game (no Undo: the room is gone)", async () => {
    const online: GameState = { ...step(newGame(), { type: "next" }), online: { v: 1 } };
    const moves: GameAction[] = [];
    for (const [button, made, hasUndo] of [["other", { type: "restart" }, true], ["ok", { type: "restart", fresh: true }, false], ["cancel", null, false]] as const) {
      const root = document.createElement("div");
      document.body.replaceChildren(root);
      const env = createEnv({ file: quizFile([2, 1]), dispatch: () => undefined });
      const strip = createUndoStrip("Undo");
      root.append(strip.element);
      let state = online;
      guarded({ root, env, undo: strip, getState: () => state, move: (action) => { moves.push(action); state = step(state, action); }, replace: (next) => { state = next; } })({ type: "restart" });
      const dialog = root.querySelector("dialog");
      expect(dialog?.textContent).toContain("You play online");
      expect([...(dialog?.querySelectorAll("button") ?? [])].map((each) => each.textContent)).toEqual(["Cancel", "Same teams", "New game"]);
      root.querySelector<HTMLElement>(`[data-confirm="${button}"]`)?.click();
      await settle();
      expect(moves.at(-1) ?? null).toEqual(made);
      expect(strip.element.hidden).toBe(!hasUndo);
      moves.length = 0;
    }
  });

  it("skipping the tiebreak questions moves on to the tie screen at once; one Undo brings back the marks and the screen", () => {
    const tied = step(step(tiebreakGame([1], [tiebreakQuestion(1, 1989), tiebreakQuestion(2, 206)]), { type: "setScore", roundId: "r1", teamId: "t1", value: 3 }), { type: "setScore", roundId: "r1", teamId: "t2", value: 3 });
    const answer = step(step(tied, { type: "jump", index: screenNames(tied).indexOf("shootout-answer tb1") }), { type: "shootMark", questionId: "tb1", teamId: "t1", value: 1990 });
    const player = setup(answer);
    player.dispatch({ type: "shootSkip", value: true });
    expect(at(player.state())).toBe("tie");
    expect(player.root.querySelector("dialog")).toBeNull();
    expect(player.strip.element.textContent).toContain("Tiebreak questions skipped");
    player.strip.element.querySelector<HTMLElement>("[data-undo]")?.click();
    expect(player.state()).toBe(answer);
  });

  it("D-10: a jump from the menu moves at once and offers “Back to where I was”: the game as it was, or a jump back once it changed", () => {
    const before = step(step(newGame(), { type: "next" }), { type: "next" });
    const player = setup(before);
    player.dispatch({ type: "jump", index: screenNames(before).indexOf("final") });
    expect(at(player.state())).toBe("final");
    expect(player.strip.element.textContent).toBe("You went to another screenBack to where I was");
    player.strip.element.querySelector<HTMLElement>("[data-undo]")?.click();
    expect(player.state()).toBe(before);
    player.dispatch({ type: "jump", index: 1 });
    player.dispatch({ type: "setScore", roundId: "r1", teamId: "t1", value: 2 });
    player.strip.element.querySelector<HTMLElement>("[data-undo]")?.click();
    expect([player.state().index, player.state().scores["r1"]?.["t1"]]).toEqual([before.index, 2]);
    player.dispatch({ type: "jump", index: before.index });
    expect(player.strip.element.hidden).toBe(true); // a jump to where the game is offers nothing
    // Moving on from where the jump went takes the offer away: it would stand over another screen.
    player.dispatch({ type: "jump", index: 1 });
    player.dispatch({ type: "next" });
    expect(player.strip.element.hidden).toBe(true);
  });

  it("D-10: ✕ in the middle of a game asks first, Cancel focused; a sample's question says its game is not kept", async () => {
    const env = createEnv({ file: quizFile([2, 1]), dispatch: () => undefined });
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    const leave = vi.fn();
    const ask = (state: GameState, isLost = false): void => { askToLeave({ root, env, getState: () => state }, leave, isLost); };
    ask(newGame());
    expect([leave.mock.calls.length, root.querySelector("dialog")]).toEqual([1, null]);
    const playing = step(step(newGame(), { type: "next" }), { type: "next" });
    ask(playing);
    expect(root.querySelector("dialog h2")?.textContent).toBe("Leave the game?");
    expect(root.querySelector("dialog p")?.textContent).toBe("The game is kept: Play continues it where you left it.");
    expect([document.activeElement?.getAttribute("data-confirm"), root.querySelector('[data-confirm="ok"]')?.hasAttribute("data-danger")]).toEqual(["cancel", false]);
    root.querySelector<HTMLElement>('[data-confirm="cancel"]')?.click();
    await settle();
    expect(leave).toHaveBeenCalledTimes(1);
    ask(playing, true);
    expect(root.querySelector("dialog p")?.textContent).toBe("A sample's game is not kept: Play starts it again from the beginning.");
    expect(root.querySelector('[data-confirm="ok"]')?.hasAttribute("data-danger")).toBe(true);
    root.querySelector<HTMLElement>('[data-confirm="ok"]')?.click();
    await settle();
    expect(leave).toHaveBeenCalledTimes(2);
    ask(step(playing, { type: "jump", index: playing.screens.length - 1 }));
    expect(leave).toHaveBeenCalledTimes(3); // the final result: nothing in progress
  });

  it("D-10: the page's Back closes the player's open dialog first, then asks like ✕; at the start it leaves at once", async () => {
    const env = createEnv({ file: quizFile([2, 1]), dispatch: () => undefined });
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    const playing = step(step(newGame(), { type: "next" }), { type: "next" });
    const options = { root, env, getState: () => playing };
    let isMenuOpen = true;
    const closeMenu = (): boolean => {
      const was = isMenuOpen;
      isMenuOpen = false;
      return was;
    };
    expect(await leaveByBack(options, closeMenu, false)).toBe(false); // the menu closed, the game stays
    expect(isMenuOpen).toBe(false);
    const asked = leaveByBack(options, closeMenu, false);
    expect(root.querySelector("dialog h2")?.textContent).toBe("Leave the game?");
    expect(document.activeElement?.getAttribute("data-confirm")).toBe("cancel");
    root.querySelector<HTMLElement>('[data-confirm="cancel"]')?.click();
    expect(await asked).toBe(false);
    const again = leaveByBack(options, closeMenu, false);
    // A Back while a question is open closes it: Cancel.
    expect(await leaveByBack(options, closeMenu, false)).toBe(false);
    expect([await again, root.querySelector("dialog")]).toEqual([false, null]);
    const leaving = leaveByBack(options, closeMenu, false);
    root.querySelector<HTMLElement>('[data-confirm="ok"]')?.click();
    expect(await leaving).toBe(true);
    expect(await leaveByBack({ ...options, getState: () => newGame() }, closeMenu, false)).toBe(true);
  });

  it("E-12: a team added to a game played alone asks first while answers are not scored yet; Cancel keeps it solo", async () => {
    const alone = step(newGame([2, 1], 1), { type: "next" });
    const answered: GameState = { ...alone, solo: { answers: { "q1.1": { type: "open", text: "Mars" }, "q1.2": { type: "open", text: "Venus" } }, marks: {} } };
    const player = setup(answered);
    player.dispatch({ type: "addTeam", name: "Team 2" });
    const dialog = player.root.querySelector("dialog");
    expect(dialog?.querySelector("h2")?.textContent).toBe("Add a team?");
    expect(dialog?.textContent).toContain("your 2 answers not scored yet are dropped. The points so far stay.");
    player.root.querySelector<HTMLElement>('[data-confirm="cancel"]')?.click();
    await settle();
    expect(player.state().teams).toHaveLength(1);
    player.dispatch({ type: "addTeam", name: "Team 2" });
    player.root.querySelector<HTMLElement>('[data-confirm="ok"]')?.click();
    await settle();
    expect(player.state().teams).toHaveLength(2);
    // A round already scored keeps its points: its answers are nothing to ask about.
    const counted = setup({ ...answered, scores: { r1: { [answered.teams[0]?.id ?? ""]: 1 } } });
    counted.dispatch({ type: "addTeam", name: "Team 2" });
    expect([counted.root.querySelector("dialog"), counted.state().teams.length]).toEqual([null, 2]);
  });

  it("starting again without points does not ask, and a game already at its start offers nothing", () => {
    const player = setup(step(newGame(), { type: "next" }));
    player.dispatch({ type: "restart" });
    expect(player.root.querySelector("dialog")).toBeNull();
    expect(player.state().index).toBe(0);
    expect(player.strip.element.textContent).toContain("The game starts again");
  });
});

describe("the Undo strip", () => {
  it("goes after five seconds, waits while the focus is on it, and runs its action once", () => {
    vi.useFakeTimers();
    const strip = createUndoStrip("Undo");
    document.body.replaceChildren(strip.element);
    const run = vi.fn();
    strip.offer("Scores cleared", run);
    vi.advanceTimersByTime(UNDO_MS - 1);
    expect(strip.element.hidden).toBe(false);
    strip.element.dispatchEvent(new Event("focusin"));
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(strip.element.hidden).toBe(false); // reaching for it never loses it
    strip.element.dispatchEvent(new Event("focusout"));
    vi.advanceTimersByTime(UNDO_MS);
    expect(strip.element.hidden).toBe(true);
    strip.element.querySelector<HTMLElement>("[data-undo]")?.click();
    expect(run).not.toHaveBeenCalled(); // too late: the offer is gone
    strip.offer("Scores cleared", run);
    strip.element.querySelector<HTMLElement>("[data-undo]")?.click();
    strip.element.querySelector<HTMLElement>("[data-undo]")?.click();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("a tap elsewhere takes it away when the tap ends, not when it lands: the place it gave back must not move the press", () => {
    vi.useFakeTimers();
    const strip = createUndoStrip("Undo");
    const other = document.createElement("button");
    const player = document.createElement("div");
    player.append(strip.element);
    document.body.replaceChildren(player, other);
    strip.offer("Tiebreak questions skipped", vi.fn());
    vi.advanceTimersByTime(1000); // past the grace of the gesture that made the offer
    other.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(strip.element.hidden).toBe(false); // the screen does not move under the finger
    other.click();
    expect(strip.element.hidden).toBe(true);
    // A scroll that began on the screen ends it too.
    strip.offer("Tiebreak questions skipped", vi.fn());
    vi.advanceTimersByTime(1000);
    other.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    document.dispatchEvent(new Event("pointercancel"));
    expect(strip.element.hidden).toBe(true);
    // A key's click (no finger down first) keeps it: S to look at the scores, then Undo.
    strip.offer("Tiebreak questions skipped", vi.fn());
    vi.advanceTimersByTime(1000);
    other.click();
    expect(strip.element.hidden).toBe(false);
  });
});

describe("the time-up sound and the screen that stays awake", () => {
  it("a timer that ran out on its own screen is a moment for the sound; a jump or a pause is not", async () => {
    const { ranOut } = await import("../src/ui/sound.ts");
    const running = step(step(step(newGame(), { type: "jump", index: 3 }), { type: "setAuto", value: false }), { type: "timerStart" });
    expect(running.timer.status).toBe("running");
    const over = step(running, { type: "tick", ms: running.timer.leftMs + 10 });
    expect(ranOut(running, over)).toBe(true);
    expect(ranOut(running, step(running, { type: "timerPause" }))).toBe(false);
    expect(ranOut(running, step(running, { type: "next" }))).toBe(false);
    expect(ranOut(over, over)).toBe(false);
  });

  it("the sound is off in a new game, switched by the menu, saved only when on, and a game saved before it existed opens with it off", async () => {
    const { restore, toSaved } = await import("../src/game/save.ts");
    const fresh = newGame();
    expect(fresh.sound).toBeUndefined();
    expect("sound" in toSaved(fresh)).toBe(false); // old saves and new ones without it have the same shape
    const on = step(fresh, { type: "setSound", value: true });
    expect(toSaved(on).sound).toBe(true);
    expect(restore(fresh, toSaved(on)).sound).toBe(true);
    expect(restore(fresh, toSaved(fresh)).sound).toBeUndefined();
    expect(step(on, { type: "setSound", value: true })).toBe(on);
    expect(step(on, { type: "setSound", value: false }).sound).toBe(false);
  });

  it("the language the host picked is part of the saved game; a game without one keeps the old shape", async () => {
    const { restore, toSaved } = await import("../src/game/save.ts");
    const fresh = newGame();
    expect("lang" in toSaved(fresh)).toBe(false);
    const bulgarian = step(fresh, { type: "setLang", lang: "bg" });
    expect(toSaved(bulgarian).lang).toBe("bg");
    expect(restore(fresh, JSON.parse(JSON.stringify(toSaved(bulgarian)))).lang).toBe("bg");
    expect(step(bulgarian, { type: "setLang", lang: "bg" })).toBe(bulgarian);
  });

  it("a break can be paused and resumed: a paused break does not count down, one that is over cannot be paused", () => {
    const onBreak = step(newGame(), { type: "break", minutes: 5 });
    const paused = step(onBreak, { type: "breakToggle" });
    expect(step(paused, { type: "tick", ms: 5000 })).toBe(paused);
    const resumed = step(paused, { type: "breakToggle" });
    expect(resumed.curtain).toEqual({ kind: "break", totalMs: 300_000, leftMs: 300_000 });
    expect(step(resumed, { type: "tick", ms: 5000 }).curtain).toMatchObject({ leftMs: 295_000 });
    const over = step(resumed, { type: "tick", ms: 400_000 });
    expect(step(over, { type: "breakToggle" })).toBe(over);
    expect(step(newGame(), { type: "breakToggle" }).curtain).toBeNull();
  });

  it("the wake lock is asked for at once, again when the page is back on show, and let go at the end", async () => {
    const { keepAwake } = await import("../src/ui/wake.ts");
    const log = { requests: 0, releases: 0 };
    const wakeLock = { request: () => { log.requests += 1; return Promise.resolve({ release: () => { log.releases += 1; return Promise.resolve(); } }); } };
    const controller = new AbortController();
    keepAwake(controller.signal, wakeLock);
    await settle();
    expect(log).toEqual({ requests: 1, releases: 0 });
    const visibility = vi.spyOn(document, "visibilityState", "get");
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(log.releases).toBe(1);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(log.requests).toBe(2);
    controller.abort();
    expect(log.releases).toBe(2);
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(log.requests).toBe(2); // nothing after the player is gone
    visibility.mockRestore();
    // A browser that lets the lock go by itself, or wants a tap first: the next tap asks again, and only while none is held.
    let freed: (() => void) | undefined;
    const fickle = { asked: 0, request: () => { fickle.asked += 1; return fickle.asked === 1 ? Promise.reject(new Error("NotAllowedError")) : Promise.resolve({ release: () => Promise.resolve(), addEventListener: (_type: string, listener: () => void) => { freed = listener; } }); } };
    const second = new AbortController();
    const tap = async (): Promise<number> => { document.dispatchEvent(new Event("pointerup")); await settle(); return fickle.asked; };
    keepAwake(second.signal, fickle);
    await settle();
    expect(await tap()).toBe(2);
    expect(await tap()).toBe(2);
    freed?.();
    expect(await tap()).toBe(3);
    second.abort();
    expect(await tap()).toBe(3);
    keepAwake(new AbortController().signal, undefined); // a browser without it: nothing happens, nothing throws
  });
});
