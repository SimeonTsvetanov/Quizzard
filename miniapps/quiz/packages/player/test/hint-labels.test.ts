// @vitest-environment jsdom
// A hint that names a button names it by the words that button carries on show (Moni 2026-12-14: the title said
// "Choose “Next”" over a button labelled "Start"). The title's hint and the pause hint are read against the bar's own
// primary button; the Undo strip's and the audience window's labels against the texts that draw them; and no player text
// may write a quoted button name by hand — only through a placeholder — so a renamed button can never leave a hint behind.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import type { Lang } from "../src/i18n/translate.ts";
import type { Commands } from "../src/ui/commands.ts";
import { createMediaCard } from "../src/ui/panel-media.ts";
import { bg } from "../src/i18n/bg.ts";
import { de } from "../src/i18n/de.ts";
import { en } from "../src/i18n/en.ts";
import { startPlayer } from "../src/player.ts";
import { quizFile } from "./helpers.ts";

class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  // jsdom has no top layer and draws nothing: a modal dialog is "open" or not, no control is seen under the Undo strip.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute("open"); };
  HTMLElement.prototype.checkVisibility = () => false;
});
afterEach(() => { vi.unstubAllGlobals(); });

const LANGS: readonly Lang[] = ["en", "bg", "de"];

/** A player of a small quiz in `lang`, on its title screen. */
function playerIn(lang: Lang): { root: HTMLElement; destroy: () => void; dispatch: ReturnType<typeof startPlayer>["dispatch"] } {
  const root = document.createElement("div");
  document.body.append(root);
  const file = quizFile([2], 2);
  const player = startPlayer({ root, file: { ...file, quiz: { ...file.quiz, language: lang } } });
  return { root, dispatch: (action) => { player.dispatch(action); }, destroy: () => { player.destroy(); root.remove(); } };
}

const primary = (root: HTMLElement): string => root.querySelector("[data-primary]")?.getAttribute("aria-label") ?? "";
/** The quoted words of a text: “…” and „…“. */
const quoted = (text: string): string[] => [...text.matchAll(/[„“]([^“”]+)[“”]/g)].map((match) => match[1] ?? "");

describe("the title's hint", () => {
  it.each(LANGS)("names the very words of the main button under it (%s)", (lang) => {
    const player = playerIn(lang);
    const hint = player.root.querySelector(".qp-view .qp-hint")?.textContent ?? "";
    expect(primary(player.root)).not.toBe("");
    expect(quoted(hint)).toEqual([primary(player.root)]);
    player.destroy();
  });
});

describe("the menu's hints", () => {
  it.each(LANGS)("pause names the words the main button and Back carry while the stage is covered; restart the Undo strip's (%s)", (lang) => {
    const player = playerIn(lang);
    // The strip's own word, before an offer of another kind ("Back to where I was") changes it for a moment.
    const undo = player.root.querySelector("[data-undo]")?.textContent;
    player.dispatch({ type: "jump", index: 2 });
    player.dispatch({ type: "black" });
    const back = player.root.querySelector('[data-control="back"]')?.getAttribute("aria-label") ?? "";
    player.root.querySelector<HTMLButtonElement>('[data-control="menu"]')?.click();
    const notes = [...player.root.querySelectorAll(".qp-menu-note")].map((element) => element.textContent);
    expect(quoted(notes.find((text) => text.includes(" B ")) ?? "")).toEqual([primary(player.root), back]);
    expect(quoted(notes.at(-1) ?? "")).toEqual([undo]);
    player.destroy();
  });
});

describe("the texts", () => {
  it.each(LANGS)("the host's note on the audience window's sound names the words of that window's button (%s)", (lang) => {
    const env = createEnv({ file: { ...quizFile([1], 2), quiz: { ...quizFile([1], 2).quiz, language: lang } }, dispatch: () => undefined });
    expect(quoted(env.t("host.blocked", { tap: env.labels.media.tapToPlay }))).toEqual([env.labels.media.tapToPlay]);
    expect(createMediaCard(env, { dispatch: () => undefined } as unknown as Commands).element.querySelector("[data-host-blocked]")?.textContent).toBe(env.t("host.blocked", { tap: env.labels.media.tapToPlay }));
  });
  it("write no quoted button name by hand: a hint takes it from a placeholder", () => {
    // The creator's "Play" is checked against the creator's own label in the creator's tests (miniapp/test/hint-labels).
    const allowed = new Set(["Играй", "Spielen"]);
    const texts = (value: unknown): string[] => (typeof value === "string" ? [value] : Object.values(value as object).flatMap(texts));
    const handWritten = [en, bg, de].flatMap(texts).flatMap(quoted).filter((words) => !words.startsWith("{{") && !allowed.has(words));
    expect(handWritten).toEqual([]);
  });
});
