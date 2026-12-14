// @vitest-environment jsdom
// A bar button (ui/bar.ts) runs its command once per press: the second tap of a double tap is no second press
// (D-10 of the 2026-12-11 audit: a double tap on Start went past the Teams screen), a key press is one. Under a black
// screen the main button only uncovers the stage, even on the last screen, where it otherwise starts the game again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPlayer } from "../src/player.ts";
import { barButton } from "../src/ui/bar.ts";
import { quizFile } from "./helpers.ts";

class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  // jsdom has no top layer: a modal dialog is "open" and nothing more.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("a bar button", () => {
  it("runs on a press and on a key press, not on the second tap of a double tap", () => {
    const run = vi.fn();
    const button = barButton("right", "Next", run);
    button.dispatchEvent(new MouseEvent("click", { detail: 1 }));
    button.dispatchEvent(new MouseEvent("click", { detail: 2 }));
    button.dispatchEvent(new MouseEvent("click", { detail: 0 }));
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("the main button on the last screen", () => {
  it("under a black screen lifts it and stays there, asking nothing; uncovered it asks before starting again", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const player = startPlayer({ root, file: quizFile([1], 2) });
    const last = player.getState().screens.length - 1;
    const [team] = player.getState().teams;
    player.dispatch({ type: "setScore", roundId: "r1", teamId: team?.id ?? "", value: 2 });
    player.dispatch({ type: "jump", index: last });
    player.dispatch({ type: "black" });
    const primary = root.querySelector<HTMLButtonElement>(".qp-bar [data-primary]");
    primary?.dispatchEvent(new MouseEvent("click", { detail: 1 }));
    expect(player.getState()).toMatchObject({ curtain: null, index: last });
    expect(document.querySelector("dialog[open]")).toBeNull();
    // The same press with the stage uncovered is "Play again": with points at stake it asks first.
    primary?.dispatchEvent(new MouseEvent("click", { detail: 1 }));
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    player.destroy();
    root.remove();
  });
});
