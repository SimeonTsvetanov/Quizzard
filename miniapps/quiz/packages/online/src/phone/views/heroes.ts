// The hero picker of P2 (SPEC O2): every hero once, in the picker's order (the player's mascots), a hero another team
// has faded in its place with "Taken" under it — while free ones are left: with more teams than heroes one may be picked
// twice (online-core HERO_COUNT). The taken ones change in place as the room tells (`lobby.taken`).
import { HERO_COUNT } from "@simeonts/quizzard-quiz-online-core";
import { MASCOTS } from "@simeonts/quizzard-quiz-player/mascots";
import { h } from "../dom.ts";
import { type Say, heroSlot } from "./frame.ts";

/** The picker and how it changes. */
export interface HeroPicker {
  readonly element: HTMLFieldSetElement;
  /** Marks the heroes taken by other teams and the one picked. */
  update(taken: readonly string[], picked: string | null): void;
}

/**
 * Returns the heroes another team has, as the picker shows them: none once every hero is taken (then any may be picked).
 * @param taken - the room's `lobby.taken`
 * @param own - this team's own hero (changing it in the lobby), never "taken" for itself
 */
export function takenByOthers(taken: readonly string[], own: string | null): readonly string[] {
  const others = taken.filter((hero) => hero !== own);
  return new Set(others).size >= HERO_COUNT ? [] : others;
}

/**
 * Returns the hero to show as picked: the one picked, while it is free; else the first free one.
 * @param picked - the hero picked so far
 * @param taken - the heroes other teams have ({@link takenByOthers})
 */
export function heroToPick(picked: string | null, taken: readonly string[]): string | null {
  if (picked !== null && !taken.includes(picked)) return picked;
  return MASCOTS.find((mascot) => !taken.includes(mascot.id))?.id ?? null;
}

/**
 * Creates the picker.
 * @param say - the page's words
 * @param onPick - a hero was picked
 */
export function heroPicker(say: Say, onPick: (hero: string) => void): HeroPicker {
  const buttons = MASCOTS.map((mascot) => {
    const name = h("span", { class: "join-hero-name" }, mascot.name);
    const button = h("button", { class: "join-hero", type: "button", "aria-pressed": "false" }, heroSlot(mascot.id, "join-hero-art"), name);
    button.addEventListener("click", () => { onPick(mascot.id); });
    return { mascot, button, name };
  });
  const element = h("fieldset", { class: "join-heroes" }, h("legend", { class: "join-label" }, say("team.heroes")), h("div", { class: "join-heroes-grid" }, ...buttons.map((entry) => entry.button)));
  return {
    element,
    update(taken, picked) {
      for (const { mascot, button, name } of buttons) {
        const isTaken = taken.includes(mascot.id);
        button.disabled = isTaken;
        button.setAttribute("aria-pressed", String(!isTaken && mascot.id === picked));
        name.textContent = isTaken ? say("team.taken") : mascot.name;
        if (isTaken) button.setAttribute("aria-label", say("team.takenLabel", { hero: mascot.name }));
        else button.removeAttribute("aria-label");
      }
    },
  };
}
