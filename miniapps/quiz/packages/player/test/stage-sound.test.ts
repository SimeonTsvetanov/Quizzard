// @vitest-environment jsdom
// The stage's sound and its last button (package P3 of the 2026-12-11 audit). C-14: one switch mutes every sound — the
// first switch of the menu on every device, a pressed button on a wide bar — kept with the game, and the stage shows a
// small mark while it is on; the time-up sound and a clip stay silent. E-05: on the last screen the main button is
// "Play again" (the menu's "Start the game again", which asks first), never a faded "Next" that does nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import { restore, toSaved } from "../src/game/save.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import { createBar } from "../src/ui/bar.ts";
import type { Commands } from "../src/ui/commands.ts";
import { menuContent } from "../src/ui/menu.ts";
import { createStage } from "../src/ui/stage.ts";
import { newGame, quizFile } from "./helpers.ts";

// jsdom has no ResizeObserver (the stage watches its own size); nothing here depends on a size.
class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); });
afterEach(() => { vi.unstubAllGlobals(); });

/** Commands that record the moves asked for. */
function recording(): { readonly commands: Commands; readonly actions: GameAction[] } {
  const actions: GameAction[] = [];
  return { actions, commands: { dispatch: (action) => { actions.push(action); }, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => undefined, toggleAudience: () => undefined, exit: null } };
}

/** A setMute move; the audience's window may send any value (the channel checks only the move's type). */
const muted = (state: GameState, value: unknown): GameState => {
  const action: { type: "setMute"; value: unknown } = { type: "setMute", value };
  return step(state, action as GameAction);
};

describe("C-14: mute", () => {
  it("is off in a new game; on and off again; anything but a boolean (from the audience's window) changes nothing", () => {
    const game = newGame([1]);
    expect(game.mute).toBeUndefined();
    const on = muted(game, true);
    expect(on.mute).toBe(true);
    expect(muted(on, true)).toBe(on);
    expect("mute" in muted(on, false)).toBe(false);
    expect(muted(game, "yes")).toBe(game);
  });

  it("is kept with the game, like the menu's other switches, and survives starting again", () => {
    const on = muted(newGame([1]), true);
    expect(toSaved(on).mute).toBe(true);
    expect(restore(newGame([1]), JSON.parse(JSON.stringify(toSaved(on)))).mute).toBe(true);
    expect(restore(newGame([1]), { ...toSaved(newGame([1])), mute: "yes" }).mute).toBeUndefined();
    expect(step(on, { type: "restart" }).mute).toBe(true);
  });

  it("is the menu's first switch, on every device, and turning it is the move", () => {
    for (const hasMouse of [true, false]) {
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(any-pointer: fine)" && hasMouse }));
      const { commands, actions } = recording();
      const env = createEnv({ file: quizFile([1]), dispatch: commands.dispatch });
      const parts = menuContent({ env, state: newGame([1]), commands, isPresenting: false, close: () => undefined });
      const first = parts.flatMap((part) => [...part.querySelectorAll<HTMLInputElement>("input.qp-switch-box")]).at(0);
      expect(first?.hasAttribute("data-mute")).toBe(true);
      expect(first?.closest(".qp-menu-option")?.textContent).toBe("MuteNo music, no clips, no time-up sound — in every window.");
      if (first) first.checked = true;
      first?.dispatchEvent(new Event("change"));
      expect(actions).toEqual([{ type: "setMute", value: true }]);
    }
  });

  it("a bar button with a pressed state: a press asks for the other state", () => {
    const { commands, actions } = recording();
    const bar = createBar(createTranslator("en"), commands);
    const button = bar.element.querySelector<HTMLButtonElement>('[data-control="mute"]');
    bar.update(newGame([1]));
    expect([button?.getAttribute("aria-label"), button?.getAttribute("aria-pressed")]).toEqual(["Mute", "false"]);
    button?.click();
    bar.update(muted(newGame([1]), true));
    expect(button?.getAttribute("aria-pressed")).toBe("true");
    button?.click();
    expect(actions).toEqual([{ type: "setMute", value: true }, { type: "setMute", value: false }]);
  });

  it("the menu button carries a mark while every sound is off (shown below 900 px, where the bar has no mute)", () => {
    const { commands } = recording();
    const bar = createBar(createTranslator("en"), commands);
    const mark = bar.element.querySelector<HTMLElement>('[data-control="menu"] [data-muted-mark]');
    bar.update(newGame([1]));
    expect(mark?.hidden).toBe(true);
    bar.update(muted(newGame([1]), true));
    expect(mark?.hidden).toBe(false);
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
  });

  it("the menu button's name says the sound is off, since its mark is drawn only (review 2026-12-12), in each language", () => {
    for (const [lang, on, off] of [["en", "Menu", "Menu, sound off"], ["bg", "Меню", "Меню, звукът е изключен"], ["de", "Menü", "Menü, Ton aus"]] as const) {
      const bar = createBar(createTranslator(lang), recording().commands);
      const menu = bar.element.querySelector<HTMLButtonElement>('[data-control="menu"]');
      bar.update(muted(newGame([1]), true));
      expect([menu?.getAttribute("aria-label"), menu?.title]).toEqual([off, `${off} (M)`]);
      bar.update(newGame([1]));
      expect([menu?.getAttribute("aria-label"), menu?.title]).toEqual([on, `${on} (M)`]);
    }
  });

  it("the stage shows a small mark while every sound is off, and its clip plays without a sound", () => {
    const env = createEnv({ file: quizFile([1]), dispatch: () => undefined });
    const stage = createStage(env, { canEdit: false, isLive: true });
    document.body.replaceChildren(stage.element);
    const mark = stage.element.querySelector<HTMLElement>("[data-muted]");
    stage.show(newGame([1]));
    expect(mark?.hidden).toBe(true);
    const clip = document.createElement("video");
    stage.element.querySelector(".qp-canvas")?.append(clip);
    stage.show(muted(newGame([1]), true));
    expect([mark?.hidden, mark?.getAttribute("role"), mark?.getAttribute("aria-label"), clip.muted]).toEqual([false, "img", "Sound off", true]);
    stage.show(newGame([1]));
    expect([mark?.hidden, clip.muted]).toEqual([true, false]);
    stage.destroy();
  });
});

describe("E-05: the main button on the last screen", () => {
  const last = (state: GameState): GameState => step(state, { type: "jump", index: state.screens.length - 1 });

  it("is \"Play again\": it can be pressed and asks for the restart (which asks before it clears points); Forward is off", () => {
    const { commands, actions } = recording();
    const bar = createBar(createTranslator("en"), commands);
    const next = bar.element.querySelector<HTMLButtonElement>('[data-control="next"]');
    bar.update(last(newGame([1])));
    expect([next?.getAttribute("aria-label"), next?.getAttribute("aria-disabled"), next?.title, next?.hasAttribute("aria-keyshortcuts")]).toEqual(["Play again", null, "Play again", false]);
    expect(bar.element.querySelector('[data-control="forward"]')?.getAttribute("aria-disabled")).toBe("true");
    next?.click();
    expect(actions).toEqual([{ type: "restart" }]);
  });

  it("is \"Next\" again on any other screen, with its key; in Bulgarian and German \"Play again\" too", () => {
    const { commands, actions } = recording();
    const bar = createBar(createTranslator("en"), commands);
    const next = bar.element.querySelector<HTMLButtonElement>('[data-control="next"]');
    bar.update(last(newGame([1])));
    bar.update(step(newGame([1]), { type: "next" }));
    expect([next?.getAttribute("aria-label"), next?.title]).toEqual(["Next", "Next (Space)"]);
    next?.click();
    expect(actions).toEqual([{ type: "next" }]);
    for (const [lang, words] of [["bg", "Играй отново"], ["de", "Nochmal spielen"]] as const) {
      const other = createBar(createTranslator(lang), recording().commands);
      other.update(last(newGame([1])));
      expect(other.element.querySelector('[data-control="next"]')?.getAttribute("aria-label")).toBe(words);
    }
  });
});
