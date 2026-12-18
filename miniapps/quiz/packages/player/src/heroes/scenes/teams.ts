// The heroes of a teams list (heroes PLAN §3.3): each team's hero stands where its number badge stood, the
// number on the hero's corner, so the name keeps its room. For the host the hero is a button that opens the
// picker; a choice closes the dialog first and then makes the move, and sync() swaps the figure inside the
// same button, so the focus stays on it. The figures stand still; on a live stage one hero at a time waves:
// a team just added, a hero just changed, a name the host stopped typing 600 ms ago (not one per key).
import type { HeroId, HeroTeam, TeamsHeroes, TeamsHeroesOptions } from "../../hero-types.ts";
import { h, releaseAfterPointer } from "../../render/h.ts";
import { HEROES_MARK } from "../mark.ts";
import { createPicker } from "../picker.ts";
import { heroOf, type TeamHero } from "../../game/cast.ts";
import { isHeroName } from "../../game/team-names.ts";
import { mascotOf } from "../../mascots.ts";
import { createFigure, type Figure } from "../rig/figure.ts";
import { stopAnimation } from "../rig/play.ts";
import type { HeroWords } from "../words/en.ts";
import { fill, teamName, textOf, wordsOf } from "../words/fill.ts";

/** How long a name must stay the same before its hero waves at it. */
export const RENAME_WAVE_MS = 600;

/** One team's slot as drawn: what is shown in it now. */
interface Slot {
  readonly element: HTMLElement;
  readonly teamId: string;
  figure: Figure;
  /** `<hero>:<colour>` of the figure shown (also the slot's `data-qh-key`). */
  key: string;
  name: string;
}

/** The waves of one list: one at a time, in the order asked; nothing once the list is gone. */
interface Waves {
  wave(slot: Slot): void;
  /** Waves once the team's name has stayed the same for {@link RENAME_WAVE_MS}. */
  waveLater(slot: Slot): void;
  stop(): void;
}

/** Creates the waves of a list; `isLive` = on a live stage (previews and the host panel never wave). */
function createWaves(isLive: boolean): Waves {
  let queue = Promise.resolve();
  let isStopped = false;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const wave = (slot: Slot): void => {
    if (!isLive || isStopped) return;
    // The slot's figure at the turn of the wave: a hero swapped meanwhile waves in its place. A wave that fails is
    // told and skipped: a rejected queue would skip every wave after it without a word.
    queue = queue.then(() => (isStopped ? undefined : slot.figure.wave())).catch((error: unknown) => { console.warn("hero wave failed", error); });
  };
  return {
    wave,
    waveLater(slot) {
      if (!isLive || isStopped) return;
      clearTimeout(timers.get(slot.teamId));
      timers.set(slot.teamId, setTimeout(() => {
        timers.delete(slot.teamId);
        wave(slot);
      }, RENAME_WAVE_MS));
    },
    stop() {
      isStopped = true;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    },
  };
}

/** A slot's `data-qh-key`: which hero in which colour it shows. */
const keyOf = ({ hero, colour }: TeamHero): string => `${hero}:${String(colour)}`;

/** What every slot of one list needs: the options, the words, the teams shown now. */
interface List {
  readonly options: TeamsHeroesOptions;
  readonly words: HeroWords;
  /** The teams as last drawn or synced (a picker opens for the team as it is now). */
  readonly teams: () => readonly HeroTeam[];
}

/** A team's name as the picker says it: as typed, or "Team 2" for an empty one (a nameless group or label says nothing). */
function shownName({ words }: List, name: string, index: number): string {
  return name.trim() === "" ? textOf(fill(words.picker.team, { n: index + 1 })) : name;
}

/**
 * The host's name of a hero button: "1. Hero of Owls: B1. Change", or "1. B1 (2). Change hero" when the team bears its
 * hero's name (no echo) — it starts with the number the button shows (WCAG 2.5.3).
 */
function labelOf(list: List, name: string, look: TeamHero, index: number): string {
  const { options, words } = list;
  const team = teamName(options.lang, shownName(list, name, index));
  const template = isHeroName(name, look.hero) ? words.picker.short : words.picker.button;
  return textOf(fill(template, { n: index + 1, team, hero: mascotOf(look.hero).name }));
}

/** Opens the picker for a slot's team (the host's window only: the audience has no dialog). */
function openPicker(list: List, slot: Slot): void {
  const { options, words } = list;
  const teams = list.teams();
  const index = teams.findIndex((team) => team.id === slot.teamId);
  const team = teams[index];
  if (team === undefined || options.openDialog === undefined) return;
  const look = heroOf(team, index);
  // The heroes the other teams have, each with the first team's name as the picker says it — "Team 2" when the team
  // bears its hero's name ("taken by B1" under B1 would say nothing).
  const taken = new Map<HeroId, string>();
  teams.forEach((other, at) => {
    const hero = heroOf(other, at).hero;
    const name = isHeroName(other.name, hero) ? textOf(fill(words.picker.team, { n: at + 1 })) : shownName(list, other.name, at);
    if (other !== team && !taken.has(hero)) taken.set(hero, name);
  });
  let close = (): void => undefined;
  const picker = createPicker({
    lang: options.lang, label: shownName(list, team.name, index), current: look.hero, colour: look.colour, taken,
    onChoose: (hero) => {
      // Closed first: the dialog gives the focus back to the hero button (its opener, also after a pointer click, which
    // let the focus go), and the move then keeps it there (sync swaps the figure inside the same button).
      close();
      options.choose({ type: "setHero", teamId: team.id, hero });
    },
  });
  options.openDialog("hero", words.picker.title, (closeDialog) => {
    close = closeDialog;
    return { content: [picker.element], opener: slot.element };
  });
  picker.focus();
}

/** Draws a team's slot: its hero (a button for the host) with its number on the corner. */
function createSlot(list: List, team: HeroTeam, index: number): Slot {
  const look = heroOf(team, index);
  const figure = createFigure({ ...look, mode: "still" });
  const number = h("span", { class: "qh-number", "aria-hidden": "true" }, String(index + 1));
  const key = keyOf(look);
  const marks = { "data-qh": HEROES_MARK, "data-qh-key": key };
  if (!list.options.canEdit) return { element: h("span", { class: "qh-slot", ...marks, "aria-hidden": "true" }, figure.element, number), teamId: team.id, figure, key, name: team.name };
  const button = h("button", { type: "button", class: "qh-slot qh-pick", ...marks, "data-focus": `hero-${team.id}`, "aria-label": labelOf(list, team.name, look, index) }, figure.element, number);
  const slot: Slot = { element: button, teamId: team.id, figure, key, name: team.name };
  // Like every button on the stage: after a click with the pointer, Space is the game's "next" again.
  releaseAfterPointer(button);
  button.addEventListener("click", () => { openPicker(list, slot); });
  return slot;
}

/** Brings a slot up to date: a new hero or colour is swapped in (and waves), a new name waves once it settles. */
function updateSlot(list: List, waves: Waves, slot: Slot, team: HeroTeam, index: number): void {
  const look = heroOf(team, index);
  const key = keyOf(look);
  const isNewHero = key !== slot.key;
  const isRenamed = team.name !== slot.name;
  if (isNewHero) {
    const figure = createFigure({ ...look, mode: "still" });
    // A wave still running would keep its safety timer on the figure taken out.
    stopAnimation(slot.figure.art);
    slot.figure.element.replaceWith(figure.element);
    slot.figure = figure;
    slot.key = key;
    slot.element.setAttribute("data-qh-key", key);
    waves.wave(slot);
  }
  slot.name = team.name;
  if (isRenamed) waves.waveLater(slot);
  if (list.options.canEdit && (isNewHero || isRenamed)) slot.element.setAttribute("aria-label", labelOf(list, team.name, look, index));
}

/**
 * Creates the heroes of a teams list.
 * @param options - the teams, the language, how the heroes move and, for the host, how a choice is made
 */
export function createTeamsHeroes(options: TeamsHeroesOptions): TeamsHeroes {
  const words = wordsOf(options.lang);
  const waves = createWaves(options.mode !== "still");
  const slots = new Map<string, Slot>();
  let teams = options.teams;
  const list: List = { options, words, teams: () => teams };
  return {
    slot(index) {
      const team = teams[index];
      if (team === undefined) throw new RangeError(`no team ${String(index)} in a list of ${String(teams.length)}`);
      const slot = createSlot(list, team, index);
      slots.set(team.id, slot);
      // A team the stage did not show before has just been added: it waves hello.
      if (options.before?.some((earlier) => earlier.id === team.id) === false) waves.wave(slot);
      return slot.element;
    },
    sync(next) {
      teams = next;
      next.forEach((team, index) => {
        const slot = slots.get(team.id);
        if (slot !== undefined) updateSlot(list, waves, slot, team, index);
      });
    },
    hint: words.picker.hint,
    destroy() {
      waves.stop();
      // A wave already running would keep its safety timer on a figure no longer in the page.
      for (const slot of slots.values()) stopAnimation(slot.figure.art);
    },
  };
}
