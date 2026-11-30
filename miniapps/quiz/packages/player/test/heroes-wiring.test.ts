// @vitest-environment jsdom
// The host's switch "Heroes on stage" (ui/menu.ts) and the host's hold on its heroes (ui/heroes-wiring.ts):
// switching on starts the load at once, the arrival draws the screen again, a failed load is told once and the
// switch then says it, with the next step, in place of its hint.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import type { Cast } from "../src/hero-cast.ts";
import type { HeroesApi } from "../src/hero-types.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import type { Commands } from "../src/ui/commands.ts";
import { wireHeroes } from "../src/ui/heroes-wiring.ts";
import { menuContent } from "../src/ui/menu.ts";
import { newGame, quizFile } from "./helpers.ts";

const api: HeroesApi = { figure: () => { throw new Error("not drawn here"); }, teams: () => { throw new Error("not drawn here"); }, scene: () => undefined };
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });
const t = createTranslator("en");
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
  it("is on for a new game, with its name and hint", () => {
    const { box } = menuFor(newGame());
    expect(box.checked).toBe(true);
    expect(box.closest(".qp-menu-option")?.textContent).toBe(`${t("menu.heroes")}${t("menu.heroesHint")}`);
  });

  it("after a failed load says so and what to do, in place of its hint", () => {
    const { box } = menuFor(newGame(), true);
    expect(box.checked).toBe(true);
    expect(box.closest(".qp-menu-option")?.textContent).toBe("Heroes on stageHeroes did not load. Reload the page when online.");
  });

  it("switching off dispatches the setting and loads nothing", () => {
    const { box, want, actions } = menuFor(newGame());
    box.click();
    expect(actions).toEqual([{ type: "setHeroes", value: false }]);
    expect(want).not.toHaveBeenCalled();
  });

  it("switching on asks the host's cast for the heroes and dispatches the setting", () => {
    const { box, want, actions } = menuFor({ ...newGame(), heroes: false });
    expect(box.checked).toBe(false);
    box.click();
    expect(want).toHaveBeenCalledTimes(1);
    expect(actions).toEqual([{ type: "setHeroes", value: true }]);
  });
});

describe("wireHeroes", () => {
  it("loads only for a game with the heroes on, and draws the screen again when they arrive", async () => {
    const load = vi.fn(() => Promise.resolve(api));
    const redraw = vi.fn();
    const wiring = wireHeroes({ source: load, t, shown: () => ({ redraw }) });
    wiring.follow({ ...newGame(), heroes: false });
    await settle();
    expect(load).not.toHaveBeenCalled();
    wiring.follow(newGame());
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
    wiring.follow(newGame());
    isPresenting = true;
    await settle();
    expect(panel.redraw).toHaveBeenCalledTimes(1);
    expect(stage.redraw).not.toHaveBeenCalled();
  });

  it("tells the host once, in the game's words, when the heroes cannot be loaded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const notify = vi.fn();
    const redraw = vi.fn();
    const wiring = wireHeroes({ source: () => Promise.reject(new Error("offline")), t: createTranslator("bg"), notify, shown: () => ({ redraw }) });
    wiring.follow(newGame());
    wiring.follow(newGame());
    await settle();
    wiring.follow(newGame());
    await settle();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(createTranslator("bg")("menu.heroesFailed"));
    expect(wiring.cast.hasFailed()).toBe(true);
    expect(redraw).not.toHaveBeenCalled();
  });

  it("stops listening once destroyed", async () => {
    const redraw = vi.fn();
    const wiring = wireHeroes({ source: () => Promise.resolve(api), t, shown: () => ({ redraw }) });
    wiring.destroy();
    wiring.follow(newGame());
    await settle();
    expect(redraw).not.toHaveBeenCalled();
  });
});
