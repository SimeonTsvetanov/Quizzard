// The wait while an AI answer's pictures download (take.ts): a card laid over the AI window with a hero drawn at
// random — a new one each time — that does its magic at the picture counter beside it ("1 of 6"), and again each
// time the counter moves on (the duck turns round and splashes it with water). The hero comes with the heroes'
// lazy chunk (play/heroes.ts, the one a game loads); until it is there, or when it cannot load, the counter and
// the words show alone. The words under the card are the window's live status, so a screen reader hears the count.
import { HERO_IDS, mascotOf } from "@simeonts/quizzard-quiz-player/mascots";
import type { HeroFigure } from "@simeonts/quizzard-quiz-player";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import type { AiWindow } from "./window.ts";

/** The number of team colours a hero can wear (heroes/catalogue.ts `TEAM_COLOURS`). */
const COLOURS = 12;

/** The wait over an AI window while its pictures download. */
export interface PicturesWait {
  /** The download moved on: `done` of `count` pictures are in. */
  step(done: number, count: number): void;
  /** Takes the card away (the pictures are in, failed, or the window closed). */
  end(): void;
}

/**
 * Lays the wait over an AI window.
 * @param app - the mounted creator
 * @param window - the AI window whose job waits
 * @param random - draws the hero and its colour (a test fixes it)
 */
export function picturesWait(app: App, window: AiWindow, random: () => number = Math.random): PicturesWait {
  const { t } = app;
  const hero = HERO_IDS[Math.floor(random() * HERO_IDS.length)] ?? "wizard";
  const { name, family } = mascotOf(hero);
  const colour = Math.floor(random() * COLOURS) % COLOURS;
  const stand = h("div", { class: "quiz-ai-wait-hero", "data-ai-wait-hero": hero });
  const counter = h("p", { class: "quiz-ai-wait-count", "aria-hidden": "true", "data-ai-wait-count": "" });
  const caption = h("p", { class: "quiz-ai-wait-caption", "aria-hidden": "true" });
  const status = h("p", { class: "quiz-ai-wait-status", role: "status", "data-ai-status": "" });
  window.cover(h("div", { class: "quiz-ai-wait", "data-ai-wait": "" }, h("div", { class: "quiz-ai-wait-card" }, h("div", { class: "quiz-ai-wait-scene" }, stand, counter), caption, status)));
  let figure: HeroFigure | undefined;
  let isOver = false;
  let shown = 0;
  const magic = (): void => {
    if (!figure) return;
    void figure.cast();
    // The counter is hit when the magic lands (the CSS delays it): the class is taken off and put back to start it again.
    counter.classList.remove("is-hit");
    counter.getBoundingClientRect();
    counter.classList.add("is-hit");
  };
  import("../../play/heroes.ts")
    .then(({ heroes }) => {
      if (isOver) return;
      figure = heroes.figure({ hero, colour, mode: "idle" });
      stand.append(figure.element);
      magic();
    })
    .catch((error: unknown) => { console.warn("the pictures' hero did not load", error); });
  return {
    step(done, count) {
      // The picture on its way: the first while none is in, the last once all are.
      const current = Math.min(done + 1, count);
      if (current === shown || isOver) return;
      shown = current;
      counter.textContent = t("ai.waitCount", { done: current, count });
      caption.textContent = t(`ai.waitMagic.${family}`, { name, n: current });
      status.textContent = t("ai.picturesLoading", { done: current, count });
      magic();
    },
    end() {
      isOver = true;
      window.cover(null);
    },
  };
}
