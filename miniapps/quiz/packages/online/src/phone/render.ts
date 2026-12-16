// Draws the phone page's screen (screen.ts) into its root: a new screen is built and its title takes the focus (a screen
// reader reads it); the same screen is changed in place, so a field keeps its focus and what was typed. The heroes'
// figures are put into their slots whenever their chunk is there.
import type { PhoneModel } from "@simeonts/quizzard-quiz-online-core";
import { isHeroId } from "@simeonts/quizzard-quiz-player/mascots";
import type { HeroStills } from "./hero-art.ts";
import { type Screen, screenKey } from "./screen.ts";
import { isAnswerInRoom } from "./states.ts";
import type { ViewContext } from "./views/context.ts";
import { type Brand, type Frame, type ViewParts, drawFrame, showLost } from "./views/frame.ts";
import { pinView } from "./views/pin.ts";
import { finalView } from "./views/final.ts";
import { questionView } from "./views/question.ts";
import { revealedView } from "./views/revealed.ts";
import { stageView } from "./views/stage.ts";
import { stateView } from "./views/states.ts";
import { teamView } from "./views/team.ts";

/**
 * The colour the phone draws every hero in: the host gives the team its colour, the phone never learns it. The first
 * team colour (blue), as the mock-ups show the heroes on the phone.
 */
export const PHONE_HERO_COLOUR = 0;

/** A screen on the page. */
export interface Drawn {
  readonly key: string;
  readonly view: ViewParts;
  readonly frame: Frame;
}

/** Builds a screen's view. */
function viewOf(context: ViewContext, screen: Screen): ViewParts {
  switch (screen.kind) {
    case "pin":
      return pinView(context, screen);
    case "team":
      return teamView(context, screen);
    case "question":
      return questionView(context, screen);
    case "final":
      return finalView(context, screen);
    case "revealed":
      return revealedView(context, screen);
    case "round":
    case "answers":
    case "answer":
    case "task":
    case "score":
    case "board":
    case "break":
    case "black":
    case "tiebreak":
      return stageView(context, screen);
    case "connecting":
    case "lobby":
    case "wait":
    case "end":
    case "removed":
    case "gone":
    case "replaced":
    case "outdated":
      return stateView(context, screen);
  }
}

/** Whether the screen sits under the banner of P7. */
function isLost(screen: Screen): boolean {
  return "lost" in screen && screen.lost;
}

/** The banner's second line: the answers the room holds, or that the team stays in the room. */
function lostLine(context: ViewContext, model: PhoneModel): string {
  return context.say(isAnswerInRoom(model) ? "lost.saved" : "lost.kept");
}

/**
 * Draws a screen: changes the one on the page in place when it is the same screen, else builds it anew.
 * @param root - the page's root
 * @param previous - what is on the page (`null` at the first draw: the focus is then left where it is)
 * @param screen - the screen to show
 * @param context - the views' inputs; `lang` is part of what makes a screen the same one
 */
export function drawScreen(root: HTMLElement, previous: Drawn | null, screen: Screen, context: ViewContext & { readonly brand: Brand }): Drawn {
  const { picture } = context.page().model;
  const key = [screenKey(screen), context.lang, picture?.name ?? "", picture?.hero ?? ""].join("|");
  if (previous?.key === key) {
    previous.view.update?.(screen);
    showLost(previous.frame, isLost(screen), lostLine(context, context.page().model));
    return previous;
  }
  previous?.view.dispose?.();
  const view = viewOf(context, screen);
  const frame = drawFrame(root, view, { brand: context.brand, say: context.say });
  showLost(frame, isLost(screen), lostLine(context, context.page().model));
  if (previous !== null) frame.title?.focus({ preventScroll: true });
  return { key, view, frame };
}

/**
 * Puts a still figure into every empty hero slot of the page (`[data-hero]`), in the phone's one colour.
 * @param root - the page's root
 * @param stills - the heroes' chunk
 */
export function paintHeroes(root: HTMLElement, stills: HeroStills): void {
  for (const slot of root.querySelectorAll<HTMLElement>("[data-hero]")) {
    const hero = slot.dataset["hero"];
    if (slot.childElementCount > 0 || !isHeroId(hero)) continue;
    slot.append(stills.createHeroStill(hero, PHONE_HERO_COLOUR));
  }
}
