// @vitest-environment jsdom
// The host's switch "Heroes on stage" (ui/menu.ts) and the host's hold on its heroes (ui/heroes-wiring.ts):
// switching on starts the load at once, the arrival draws the screen again, a failed load is told once and the
// switch then says it, with the next step, in place of its hint; a whole game put back (Undo) is followed at once.
import { type Mock, afterEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import type { Cast } from "../src/hero-cast.ts";
import type { HeroesApi } from "../src/hero-types.ts";
import { createPlayer } from "../src/play.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import type { Commands } from "../src/ui/commands.ts";
import { wireHeroes } from "../src/ui/heroes-wiring.ts";
import { menuContent } from "../src/ui/menu.ts";
import { newGame, quizFile } from "./helpers.ts";

const api: HeroesApi = { figure: () => { throw new Error("not drawn here"); }, teams: () => { throw new Error("not drawn here"); }, scene: () => undefined };
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });
const t = createTranslator("en");
/** A game with the heroes on (the core's own new game has them off; the host's player turns them on, `chosen`). */
const on = (): GameState => ({ ...newGame(), heroes: true });
afterEach(() => { vi.restoreAllMocks(); });

/** A cast that only records being asked (`want`); `hasFailed` = its load failed. */
function fakeCast(hasFailed = false): { cast: Cast; want: ReturnType<typeof vi.fn> } {
  const want = vi.fn();
  return { cast: { get: () => null, hasFailed: () => hasFailed, want, onReady: () => () => undefined, onFailed: () => () => undefined }, want };
}

/** The menu of a game, its heroes switch and what it dispatched. */
function menuFor(state: GameState, hasFailed = false): { box: HTMLInputElement; want: ReturnType<typeof vi.fn>; actions: GameAction[] } {
  const { cast, want } = fakeCast(hasFailed);
  const actions: GameAction[] = [];
  const commands: Commands = { dispatch: (action) => { actions.push(action); }, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => undefined, toggleAudience: () => undefined, exit: null };
  const env = createEnv({ file: quizFile([1]), dispatch: commands.dispatch, cast });
  const menu = document.createElement("div");
  menu.append(...menuContent({ env, state, commands, isPresenting: false, close: () => undefined }));
  document.body.replaceChildren(menu); // jsdom fires a checkbox's change only in the document
  const box = menu.querySelector<HTMLInputElement>("input[data-heroes]");
  if (!box) throw new Error("no heroes switch");
  return { box, want, actions };
}

describe("the menu's switch Heroes on stage", () => {
  it("is off for a game without them, with its name and hint", () => {
    const { box } = menuFor(newGame());
    expect(box.checked).toBe(false);
    expect(box.closest(".qp-menu-option")?.textContent).toBe(`${t("menu.heroes")}${t("menu.heroesHint")}`);
  });

  it("after a failed load says so and what to do, in place of its hint", () => {
    const { box } = menuFor(on(), true);
    expect(box.checked).toBe(true);
    expect(box.closest(".qp-menu-option")?.textContent).toBe("Heroes on stageHeroes did not load. Reload the page when online.");
  });

  it("switching off dispatches the setting with the words of a default name, and loads nothing", () => {
    const { box, want, actions } = menuFor(on());
    box.click();
    expect(actions).toEqual([{ type: "setHeroes", value: false, teamName: "Team {{n}}" }]);
    expect(want).not.toHaveBeenCalled();
  });

  it("switching on dispatches the setting; the move asks for the heroes (wireHeroes.follow), not the menu", () => {
    const { box, want, actions } = menuFor(newGame());
    expect(box.checked).toBe(false);
    box.click();
    expect(actions).toEqual([{ type: "setHeroes", value: true, teamName: "Team {{n}}" }]);
    expect(want).not.toHaveBeenCalled();
  });
});

describe("wireHeroes", () => {
  it("loads only for a game with the heroes on, and draws the screen again when they arrive", async () => {
    const load = vi.fn(() => Promise.resolve(api));
    const redraw = vi.fn();
    const wiring = wireHeroes({ source: load, t, shown: () => ({ redraw }) });
    wiring.follow(newGame());
    await settle();
    expect(load).not.toHaveBeenCalled();
    wiring.follow(on());
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    expect(redraw).toHaveBeenCalledTimes(1);
    expect(wiring.cast.get()).toBe(api);
  });

  it("draws again what the host sees when the heroes arrive, not what it saw when they were asked for", async () => {
    const stage = { redraw: vi.fn() };
    const panel = { redraw: vi.fn() };
    let isPresenting = false;
    const wiring = wireHeroes({ source: () => Promise.resolve(api), t, shown: () => (isPresenting ? panel : stage) });
    wiring.follow(on());
    isPresenting = true;
    await settle();
    expect(panel.redraw).toHaveBeenCalledTimes(1);
    expect(stage.redraw).not.toHaveBeenCalled();
  });

  it("tells the host once, in the game's words, when the heroes cannot be loaded, and draws the screen again (its switch says it)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const notify = vi.fn();
    const redraw = vi.fn();
    const wiring = wireHeroes({ source: () => Promise.reject(new Error("offline")), t: createTranslator("bg"), notify, shown: () => ({ redraw }) });
    wiring.follow(on());
    wiring.follow(on());
    await settle();
    wiring.follow(on());
    await settle();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(createTranslator("bg")("menu.heroesFailed"));
    expect(wiring.cast.hasFailed()).toBe(true);
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  it("stops listening once destroyed", async () => {
    const redraw = vi.fn();
    const wiring = wireHeroes({ source: () => Promise.resolve(api), t, shown: () => ({ redraw }) });
    wiring.destroy();
    wiring.follow(on());
    await settle();
    expect(redraw).not.toHaveBeenCalled();
  });
});

describe("the device's choice of the heroes (H-15)", () => {
  /** A choice kept in memory, as the app's prefs or the exported page's localStorage keep it. */
  function memory(value: unknown = null): { load: () => unknown; save: Mock<(next: unknown) => void> } {
    let kept = value;
    return { load: () => kept, save: vi.fn((next: unknown) => { kept = next; }) };
  }

  it("a new game starts with them on unless the device keeps exactly false, where the heroes are to be had", () => {
    const source = (): Promise<HeroesApi> => Promise.resolve(api);
    const chosen = (choice: Parameters<typeof wireHeroes>[0]["choice"], from: typeof source | undefined = source): boolean => wireHeroes({ source: from, t, shown: () => ({ redraw: () => undefined }), choice }).chosen();
    expect(chosen(memory(false))).toBe(false);
    for (const kept of [null, true, "false", 0, {}]) expect(chosen(memory(kept))).toBe(true);
    expect(chosen(undefined)).toBe(true);
    expect(wireHeroes({ source: undefined, t, shown: () => ({ redraw: () => undefined }), choice: memory(true) }).chosen()).toBe(false);
    expect(chosen({ load: () => { throw new Error("no storage"); }, save: () => undefined })).toBe(true);
  });

  it("keeps a change of the switch, not the game a player starts or goes on with", () => {
    const choice = memory();
    const wiring = wireHeroes({ source: () => Promise.resolve(api), t, shown: () => ({ redraw: () => undefined }), choice });
    wiring.follow(newGame());
    wiring.follow(newGame());
    expect(choice.save).not.toHaveBeenCalled();
    wiring.follow(on());
    expect(choice.save).toHaveBeenLastCalledWith(true);
    wiring.follow(on());
    wiring.follow(newGame());
    expect(choice.save.mock.calls).toEqual([[true], [false]]);
    expect(wiring.chosen()).toBe(false);
  });

  it("a game that goes on with the heroes on keeps nothing until the host switches", () => {
    const choice = memory(false);
    const wiring = wireHeroes({ source: () => Promise.resolve(api), t, shown: () => ({ redraw: () => undefined }), choice });
    wiring.follow(on());
    expect(choice.save).not.toHaveBeenCalled();
    expect(() => { wireHeroes({ source: undefined, t, shown: () => ({ redraw: () => undefined }), choice: { load: () => null, save: () => { throw new Error("full"); } } }).follow(newGame()); }).not.toThrow();
  });
});

describe("the host's player and the device's choice (H-15)", () => {
  /** jsdom has no ResizeObserver (the stage watches its own size); nothing here depends on a size. */
  class NoResize {
    observe(): void { /* not needed */ }
    unobserve(): void { /* not needed */ }
    disconnect(): void { /* not needed */ }
  }

  it("Undo of \"Start the game again\" puts the game's switch back as the device's choice at once, not on the next move", () => {
    vi.stubGlobal("ResizeObserver", NoResize);
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    let kept: unknown = null;
    const save = vi.fn((value: unknown) => { kept = value; });
    // The heroes never arrive: only the choice is looked at here.
    const player = createPlayer({ root, file: quizFile([1]), heroes: () => new Promise<HeroesApi>(() => undefined), heroesChoice: { load: () => kept, save } });
    try {
      expect(player.getState().heroes).toBe(true); // a new device: on from the start, and nothing is kept for it
      player.dispatch({ type: "restart" }); // no points: at once, with Undo
      player.dispatch({ type: "setHeroes", value: false, teamName: "Team {{n}}" });
      expect(save.mock.calls).toEqual([[false]]);
      root.querySelector<HTMLButtonElement>("[data-undo]")?.click();
      expect(player.getState().heroes).toBe(true);
      expect(save.mock.calls).toEqual([[false], [true]]);
      player.dispatch({ type: "next" });
      expect(save.mock.calls).toEqual([[false], [true]]);
    } finally {
      player.destroy();
      vi.unstubAllGlobals();
    }
  });
});
