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
import { en, type Messages } from "../src/i18n/en.ts";
import { createPlayer } from "../src/play.ts";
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

/** Lets the microtask in which the players of two languages change places run (play.ts). */
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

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

  it.each(LANGS)("names the button's words and mark once a black screen drawn over it in another language lifts (%s)", async (lang) => {
    const root = document.createElement("div");
    document.body.append(root);
    const file = quizFile([2], 2);
    const other: Lang = lang === "en" ? "bg" : "en";
    const player = createPlayer({ root, file: { ...file, quiz: { ...file.quiz, language: lang } } });
    player.dispatch({ type: "black" });
    // The new language draws the title again under the black screen (play.ts keeps the curtain).
    player.dispatch({ type: "setLang", lang: other });
    await settle();
    player.dispatch({ type: "next" });
    expect(player.getState().curtain).toBeNull();
    const hint = root.querySelector(".qp-view .qp-hint");
    expect(quoted(hint?.textContent ?? "")).toEqual([primary(root)]);
    // Where the button shows its mark alone, the hint shows that same mark (styles/views.css).
    const marks = (selector: string): string[] => Array.from(root.querySelectorAll(`${selector} svg > *`), (part) => Array.from(part.attributes, ({ name, value }) => `${name}=${value}`).join(" "));
    expect(marks(".qp-hint-mark")).not.toEqual([]);
    expect(marks(".qp-hint-mark")).toEqual(marks("[data-primary]"));
    player.destroy();
    root.remove();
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

  /** Every text of a dictionary with its key path: `["menu.pauseHint", "…"]`. */
  const entries = (node: unknown, prefix = ""): [string, string][] =>
    (typeof node === "string" ? [[prefix, node]] : Object.entries(node as object).flatMap(([key, value]) => entries(value, prefix === "" ? key : `${prefix}.${key}`)));
  /** The bar's labels (`control.*`) a `*Hint` text writes as a whole word, unquoted: "menu.pauseHint: Next". */
  const bareLabels = (words: Messages): string[] => {
    const labels = [...new Set(entries(words.control).map(([, label]) => label))];
    const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    return entries(words).filter(([key]) => key.endsWith("Hint")).flatMap(([key, text]) =>
      labels.filter((label) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(label)}(?![\\p{L}\\p{N}])`, "u").test(text)).map((label) => `${key}: ${label}`));
  };

  it("write no button's label into a hint as a plain word either (the old “Next, Back or B”)", () => {
    expect(bareLabels({ ...en, menu: { ...en.menu, pauseHint: "Next, Back or B brings the quiz back." } })).toEqual(["menu.pauseHint: Back", "menu.pauseHint: Next"]);
    // German's "Punkte" is the teams' points here, not the Scores button.
    const allowed = new Set(["de menu.restartHint: Punkte"]);
    const bare = ([["en", en], ["bg", bg], ["de", de]] as const).flatMap(([lang, words]) => bareLabels(words).map((hit) => `${lang} ${hit}`));
    expect(bare.filter((hit) => !allowed.has(hit))).toEqual([]);
  });
});
