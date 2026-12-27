// @vitest-environment jsdom
// The menu on a touch screen (D-09 and D-13 of the 2026-12-11 audit): the switches and the language come first, the grid
// of screens after the tools, no keys a phone has not got, and a line that says what the audience window is for.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEnv, withExtension } from "../src/env.ts";
import type { PlayerExtension } from "../src/extension.ts";
import type { Commands } from "../src/ui/commands.ts";
import { menuContent } from "../src/ui/menu.ts";
import { newGame, quizFile } from "./helpers.ts";

const commands: Commands = { dispatch: () => undefined, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => undefined, toggleAudience: () => undefined, exit: null };

/** The menu's parts in order, each by its heading, its switch or its mark, on a screen with or without a mouse. */
function partsWith(hasMouse: boolean, extension?: PlayerExtension): string[] {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(any-pointer: fine)" && hasMouse }));
  const env = withExtension(createEnv({ file: quizFile([1]), dispatch: commands.dispatch }), extension);
  return menuContent({ env, state: newGame(), commands, isPresenting: false, close: () => undefined }).map((part) =>
    part.querySelector("h3")?.textContent ?? part.querySelector("input")?.getAttribute("class") ?? [...part.attributes].map((one) => one.name).find((name) => name.startsWith("data-")) ?? part.className);
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("the menu's order", () => {
  it("with a mouse: the grid first, the keys before starting again", () => {
    expect(partsWith(true)).toEqual(["Go to", "qp-switch-box", "qp-switch-box", "qp-switch-box", "qp-switch-box", "Pause the room", "qp-menu-tools", "Language", "Keys", "qp-menu-section qp-menu-end"]);
  });

  it("on a touch screen: the switches and the language first, the audience window's line, the grid, no keys", () => {
    expect(partsWith(false)).toEqual(["qp-switch-box", "qp-switch-box", "qp-switch-box", "qp-switch-box", "Language", "Pause the room", "qp-menu-tools", "data-audience-note", "Go to", "qp-menu-section qp-menu-end"]);
  });

  it("an extension's parts come first on every screen; with none, the menu is the player's own", () => {
    const late = (): readonly HTMLElement[] => [Object.assign(document.createElement("section"), { className: "fake-part" })];
    for (const hasMouse of [true, false]) {
      expect(partsWith(hasMouse, { menu: late })).toEqual(["fake-part", ...partsWith(hasMouse)]);
      expect(partsWith(hasMouse, { menu: () => [] })).toEqual(partsWith(hasMouse));
    }
  });
});
