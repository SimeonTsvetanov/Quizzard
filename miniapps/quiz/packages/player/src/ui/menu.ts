// The menu (M): every screen as a grid to jump to; whether questions run by themselves, the sound and
// the heroes; the black screen and a break; the tools; the keys; and, apart at the end, starting again. On a touch
// screen (a phone, a tablet) the switches and the language come first, the grid after them and no keys (D-09).
import { EXTENSIBLE } from "../game/extensible.ts";
import { BREAK_MINUTES, type GameState } from "../game/state.ts";
import { MENU_LANGUAGES, type Lang } from "../hero-types.ts";
import { menuLanguageName } from "../menu-languages.ts";
import { h } from "../render/h.ts";
import { icon, type StageIcon } from "../render/icons.ts";
import type { PlayEnv } from "../views/context.ts";
import { heroesShown } from "../views/heroes.ts";
import type { Commands } from "./commands.ts";
import { creditsDoor } from "./credits.ts";
import { COVERED_FACE } from "./primary-face.ts";
import { jumpGrid } from "./menu-jump.ts";

/** What the menu needs. */
export interface MenuOptions {
  readonly env: PlayEnv;
  readonly state: GameState;
  readonly commands: Commands;
  readonly isPresenting: boolean;
  /** Closes the menu (after a choice). */
  readonly close: () => void;
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  return h("section", { class: "qp-menu-section" }, h("h3", { class: "qp-menu-heading" }, title), ...children);
}

function menuButton(name: StageIcon | null, label: string, run: () => void, props: Readonly<Record<string, string>> = {}): HTMLButtonElement {
  const button = h("button", { type: "button", class: "qp-menu-button", ...props });
  if (name !== null) button.append(icon(name, 20));
  button.append(h("span", {}, label));
  button.addEventListener("click", run);
  return button;
}

/** The black screen and a break: what the room sees while nothing is asked. */
function pauses({ env, state, commands, close }: MenuOptions): HTMLElement {
  const then = (run: () => void) => (): void => {
    run();
    close();
  };
  const black = menuButton("black", env.t("control.black"), then(() => { commands.dispatch({ type: "black" }); }), { "data-menu": "black", "aria-pressed": String(state.curtain?.kind === "black") });
  const breaks = BREAK_MINUTES.map((minutes) => menuButton("break", env.t("menu.breakMinutes", { n: minutes }), then(() => { commands.dispatch({ type: "break", minutes }); }), { "data-break": String(minutes) }));
  const row = h("div", { class: "qp-menu-tools" }, black, ...breaks);
  if (state.curtain?.kind === "break") row.append(menuButton("x", env.t("menu.breakEnd"), then(() => { commands.dispatch({ type: "uncover" }); }), { "data-break": "end" }));
  return section(env.t("menu.pause"), row, h("p", { class: "qp-menu-note" }, env.t("menu.pauseHint", { next: env.t(COVERED_FACE.label), back: env.t("control.back") })));
}

/** One switch of the menu: its mark for tests, whether it is on, its words and what turning it does. */
interface MenuSwitch {
  readonly mark: string;
  readonly isOn: boolean;
  readonly label: string;
  readonly note: string;
  readonly onChange: (isOn: boolean) => void;
}

function menuSwitch({ mark, isOn, label, note, onChange }: MenuSwitch): HTMLElement {
  const box = h("input", { type: "checkbox", class: "qp-switch-box", [mark]: "" });
  box.checked = isOn;
  box.addEventListener("change", () => { onChange(box.checked); });
  return h("div", { class: "qp-menu-option" }, h("label", { class: "qp-switch" }, box, h("span", {}, label)), h("p", { class: "qp-menu-note" }, note));
}

/**
 * The switches "Mute", "Questions run by themselves", "Sound when time is up" (off unless the host turns it on) and
 * "Heroes on stage" (the Teams screen's "Heroes" too, H-15: one setting; the move loads the heroes once they are on,
 * player.ts). When the heroes could not be loaded, their switch says so and what to do instead of its hint: it may be
 * on with nothing behind it.
 */
function switches({ env: { t, cast }, state, commands: { dispatch } }: MenuOptions): HTMLElement[] {
  return [
    // C-14: mute first, on every device: the quick way to silence a room.
    menuSwitch({ mark: "data-mute", isOn: state.mute === true, label: t("control.mute"), note: t("menu.muteHint"), onChange: (value) => { dispatch({ type: "setMute", value }); } }),
    menuSwitch({ mark: "data-auto", isOn: state.auto, label: t("menu.auto"), note: t("menu.autoHint"), onChange: (value) => { dispatch({ type: "setAuto", value }); } }),
    menuSwitch({ mark: "data-sound", isOn: state.sound === true, label: t("menu.sound"), note: t("menu.soundHint"), onChange: (value) => { dispatch({ type: "setSound", value }); } }),
    menuSwitch({
      mark: "data-heroes", isOn: heroesShown(state), label: t("menu.heroes"), note: t(cast.hasFailed() ? "menu.heroesFailed" : "menu.heroesHint"),
      onChange: (value) => { dispatch({ type: "setHeroes", value, teamName: t("teamName") }); },
    }),
  ];
}

/** The language of the stage: the quiz's own unless the host picks another one of the languages on show. */
function languageSection({ env, commands, close }: MenuOptions): HTMLElement {
  const pick = (lang: Lang): HTMLButtonElement => menuButton(null, menuLanguageName(lang), () => {
    close();
    commands.dispatch({ type: "setLang", lang });
  }, { "data-lang": lang, lang, "aria-pressed": String(env.lang === lang) });
  return section(env.t("menu.language"), h("div", { class: "qp-menu-tools" }, ...MENU_LANGUAGES.map(pick)));
}

/** "Start the game again", in a part of its own at the end: it asks before any points are cleared (ui/guards.ts). */
function restartSection({ env, commands, close }: MenuOptions): HTMLElement {
  const button = menuButton("reset", env.t("menu.restart"), () => {
    close();
    commands.dispatch({ type: "restart" });
  }, { "data-restart": "", "data-danger": "" });
  return h("section", { class: "qp-menu-section qp-menu-end" }, button, h("p", { class: "qp-menu-note" }, env.t("menu.restartHint", { undo: env.t("undo.action") })));
}

const KEY_LINES: readonly (readonly [string, "menu.keyNext" | "menu.keyBack" | "menu.keyTimer" | "menu.keyReset" | "menu.keyClip" | "menu.keyZoom" | "menu.keyBlack" | "menu.keyMenu" | "menu.keyScores" | "menu.keyFull"])[] = [
  ["Space  →  PgDn", "menu.keyNext"], ["←  PgUp", "menu.keyBack"], ["T", "menu.keyTimer"], ["R", "menu.keyReset"], ["P", "menu.keyClip"], ["Z", "menu.keyZoom"], ["B", "menu.keyBlack"],
  ["M", "menu.keyMenu"], ["S", "menu.keyScores"], ["F", "menu.keyFull"],
];

/** A screen with no mouse or trackpad: no keys to list, and the grid of screens would push the settings far down. */
function isTouch(): boolean {
  return typeof window.matchMedia === "function" && !window.matchMedia("(any-pointer: fine)").matches;
}

/**
 * The content of the menu dialog.
 * @param options - the game, the commands and how to close the menu
 */
export function menuContent(options: MenuOptions): readonly HTMLElement[] {
  const { env, commands, close, isPresenting } = options;
  const then = (run: () => void) => (): void => {
    close();
    run();
  };
  const tools = h("div", { class: "qp-menu-tools" },
    menuButton("scores", env.t("control.scores"), then(commands.openScores), { "data-menu": "scores" }),
    menuButton("audience", env.t(isPresenting ? "control.closeAudience" : "control.audience"), then(commands.toggleAudience), { "data-menu": "audience" }),
    menuButton("fullscreen", env.t("control.fullscreen"), then(commands.toggleFullscreen), { "data-menu": "fullscreen" }));
  const credits = creditsDoor(env);
  if (credits) tools.append(menuButton("info", credits.title, then(credits.open), { "data-menu": "credits" }));
  if (commands.exit) tools.append(menuButton("x", env.t("control.exit"), then(commands.exit), { "data-menu": "exit" }));
  // First, on every device: a part an extension adds is about what is happening now (a team at the door).
  const more = EXTENSIBLE ? (env.extension?.menu?.(options) ?? []) : [];
  const jump = section(env.t("menu.jump"), jumpGrid(options));
  if (isTouch()) {
    const note = h("p", { class: "qp-menu-note", "data-audience-note": "" }, env.t("menu.audienceHint"));
    return [...more, ...switches(options), languageSection(options), pauses(options), tools, note, jump, restartSection(options)];
  }
  const keys = h("dl", { class: "qp-keys" }, ...KEY_LINES.flatMap(([key, label]) => [h("dt", {}, h("kbd", {}, key)), h("dd", {}, env.t(label))]));
  return [...more, jump, ...switches(options), pauses(options), tools, languageSection(options), section(env.t("menu.keys"), keys), restartSection(options)];
}
