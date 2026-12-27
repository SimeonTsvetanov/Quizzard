// Draws the phone page's screen (screen.ts) into its root: a new screen is built and its title takes the focus (a screen
// reader reads it); the same screen is changed in place, so a field keeps its focus and what was typed. The heroes'
// figures are put into their slots whenever their chunk is there.
import type { PhoneModel } from "@simeonts/quizzard-quiz-online-core";
import { isHeroId } from "@simeonts/quizzard-quiz-player/mascots";
import { h, icon } from "./dom.ts";
import type { HeroStills } from "./hero-art.ts";
import { type Screen, screenKey } from "./screen.ts";
import { type LateNote, lateNotes, missingCount } from "./handed.ts";
import { isAnswerInRoom } from "./states.ts";
import type { ViewContext } from "./views/context.ts";
import { type Brand, type Frame, type ViewParts, drawFrame, sayOver, showLost } from "./views/frame.ts";
import { handedView } from "./views/handed.ts";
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
    case "handed":
      return handedView(context, screen);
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

/** What makes a screen the same one: it is changed in place while this stays. */
function keyOf(screen: Screen, context: ViewContext): string {
  const { picture } = context.page().model;
  return [screenKey(screen), context.lang, picture?.name ?? "", picture?.hero ?? ""].join("|");
}

/** The loud line: how many of the team's answers the quizmaster does not have. */
function missingLine(count: number, { say, lang }: ViewContext): readonly Node[] {
  const isOne = new Intl.PluralRules(lang).select(count) === "one";
  return [icon("alert", 24), h("span", {}, h("strong", {}, say(isOne ? "handed.missing.one" : "handed.missing.other", { n: count })), " ", say("handed.tell"))];
}

/** The calm line: a change that came too late, and what counts in its place. */
function lateLine({ no, hasEarlier, isPast }: LateNote, { say }: ViewContext): Node {
  const change = say(isPast ? "handed.latePast" : "handed.late", { no });
  const answer = say(isPast ? "handed.lateAnswerPast" : "handed.lateAnswer", { no });
  const words = hasEarlier ? [h("strong", {}, change), " ", say("handed.lateCounts")] : [h("strong", {}, answer)];
  return h("span", {}, icon("timeUp"), h("span", {}, ...words));
}

/**
 * The lines over the screen: the connection lost, answers the quizmaster lacks, changes that came too late (the round's
 * list and the final answers say their own). A line about a late change stays on its screen once the team has seen it
 * (late-seen.ts): the model no longer lists it, and the next screen does not say it again.
 */
function drawLines(frame: Frame, screen: Screen, context: ViewContext): void {
  const { model } = context.page();
  showLost(frame, isLost(screen), lostLine(context, model));
  const count = missingCount(model);
  sayOver(frame.missing, count === 0 ? "" : String(count), () => missingLine(count, context));
  const isListed = screen.kind === "final" || (screen.kind === "handed" && screen.handed.rows.length > 0);
  const notes = lateNotes(model).filter((note) => note.isPast || !isListed);
  if (notes.length > 0) sayOver(frame.late, JSON.stringify(notes), () => notes.map((each) => lateLine(each, context)));
}

/**
 * Sends what the screen on the page holds typed and not sent, when another screen is about to take its place.
 * @param previous - what is on the page
 * @param screen - the screen to show
 * @param context - the views' inputs
 * @returns whether something went out: the page's state changed and was drawn again meanwhile
 */
export function flushLeft(previous: Drawn | null, screen: Screen, context: ViewContext): boolean {
  return previous !== null && previous.key !== keyOf(screen, context) && previous.view.flush?.() === true;
}

/**
 * Draws a screen: changes the one on the page in place when it is the same screen, else builds it anew.
 * @param root - the page's root
 * @param previous - what is on the page (`null` at the first draw: the focus is then left where it is)
 * @param screen - the screen to show
 * @param context - the views' inputs; `lang` is part of what makes a screen the same one
 */
export function drawScreen(root: HTMLElement, previous: Drawn | null, screen: Screen, context: ViewContext & { readonly brand: Brand }): Drawn {
  const key = keyOf(screen, context);
  if (previous?.key === key) {
    previous.view.update?.(screen);
    drawLines(previous.frame, screen, context);
    return previous;
  }
  previous?.view.dispose?.();
  const view = viewOf(context, screen);
  const frame = drawFrame(root, view, { brand: context.brand, say: context.say });
  drawLines(frame, screen, context);
  // Another screen starts at its top, wherever the last one was scrolled to.
  if (previous !== null) root.ownerDocument.documentElement.scrollTop = 0;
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
