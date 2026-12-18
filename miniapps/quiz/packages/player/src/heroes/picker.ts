// The hero picker (heroes PLAN §3.3): every hero of mascots.ts as a button with `aria-pressed` in a group named after
// the team, inside the player's own dialog (scenes/teams.ts opens it). One tab stop: the chosen hero; the
// arrows move the focus, Enter or Space choose (native buttons). A hero another team has is shown taken — dimmed, with
// the team's name — and cannot be chosen (Moni 2026-12-18: every team a hero of its own); it keeps its focus stop
// (`aria-disabled`, not `disabled`), so the arrows still pass over it and a screen reader still names it. An option moves (idle) only while it has the focus or the pointer, so at
// most two figures animate. The options wear the menu's own button look (`qp-menu-button`, pressed = accent) —
// the same window, the same buttons.
import type { HeroId, Lang } from "../hero-types.ts";
import { HERO_IDS, mascotOf } from "../mascots.ts";
import { h } from "../render/h.ts";
import { HEROES_MARK } from "./mark.ts";
import { createFigure } from "./rig/figure.ts";
import { fill, teamName, textOf, wordsOf } from "./words/fill.ts";

/** Inputs of {@link createPicker}. */
export interface PickerOptions {
  readonly lang: Lang;
  /** The group's accessible name: the team's name. */
  readonly label: string;
  /** The team's hero now (pressed, and the one tab stop). */
  readonly current: HeroId;
  /** The team's colour, 0–11: every option shows it. */
  readonly colour: number;
  /** The heroes other teams have, each with the name of (the first) team that has it: shown taken, not choosable. */
  readonly taken?: ReadonlyMap<HeroId, string>;
  /** Called with the hero the host chose (the current one too); never with a taken one. */
  readonly onChoose: (hero: HeroId) => void;
}

/** A drawn picker. */
export interface Picker {
  readonly element: HTMLElement;
  /** Puts the focus on the chosen hero (call it once the picker is in the page). */
  focus(): void;
}

/** Keys that move the focus, and where to: one step back or on, or the first or last option. */
const MOVES: Readonly<Record<string, (at: number, size: number) => number>> = {
  ArrowRight: (at, size) => (at + 1) % size,
  ArrowDown: (at, size) => (at + 1) % size,
  ArrowLeft: (at, size) => (at - 1 + size) % size,
  ArrowUp: (at, size) => (at - 1 + size) % size,
  Home: () => 0,
  End: (_at, size) => size - 1,
};

/** One option: the hero in the team's colour, its name, and for the chosen one a small tag. */
function createOption(hero: HeroId, { lang, current, colour, taken }: PickerOptions): HTMLButtonElement {
  const words = wordsOf(lang);
  const isCurrent = hero === current;
  const takenBy = isCurrent ? undefined : taken?.get(hero);
  const figure = createFigure({ hero, colour, mode: "still" });
  const name = h("span", { class: "qh-choice-name" }, mascotOf(hero).name);
  // The pressed state says it to assistive technology already; the tag is for the eye.
  if (isCurrent) name.append(h("small", { class: "qh-choice-tag", "aria-hidden": "true" }, words.picker.current));
  // The taken tag is read out too: it says why the option does nothing.
  if (takenBy !== undefined) name.append(h("small", { class: "qh-choice-tag" }, textOf(fill(words.picker.taken, { team: teamName(lang, takenBy) }))));
  const button = h("button", { type: "button", class: "qp-menu-button qh-choice", "data-hero": hero, "aria-pressed": String(isCurrent), tabindex: isCurrent ? "0" : "-1", ...(takenBy === undefined ? {} : { "aria-disabled": "true", "data-taken": "" }) }, figure.element, name);
  let isHovered = false;
  const follow = (): void => { figure.setMode(isHovered || document.activeElement === button ? "idle" : "still"); };
  button.addEventListener("focus", follow);
  button.addEventListener("blur", follow);
  button.addEventListener("pointerenter", () => { isHovered = true; follow(); });
  button.addEventListener("pointerleave", () => { isHovered = false; follow(); });
  return button;
}

/** Moves the focus (and the one tab stop) between the options with the arrow keys, Home and End. */
function roveFocus(group: HTMLElement, options: readonly HTMLButtonElement[]): void {
  group.addEventListener("keydown", (event) => {
    const move = MOVES[event.key];
    const at = options.findIndex((option) => option === document.activeElement);
    if (move === undefined || at < 0) return;
    event.preventDefault();
    const target = options[move(at, options.length)];
    if (target === undefined) return;
    for (const option of options) option.tabIndex = option === target ? 0 : -1;
    target.focus();
  });
}

/**
 * Creates the hero picker of one team.
 * @param options - the language, the team's name, hero and colour, and what a choice does
 */
export function createPicker(options: PickerOptions): Picker {
  const buttons = HERO_IDS.map((hero) => {
    const button = createOption(hero, options);
    button.addEventListener("click", () => { if (!button.hasAttribute("data-taken")) options.onChoose(hero); });
    return button;
  });
  const element = h("div", { class: "qp-menu-list qh-picker", "data-qh": HEROES_MARK, role: "group", "aria-label": options.label }, ...buttons);
  roveFocus(element, buttons);
  return {
    element,
    focus() { buttons.find((button) => button.tabIndex === 0)?.focus(); },
  };
}
