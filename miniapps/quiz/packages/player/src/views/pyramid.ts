// The Golden pyramid's question screen (Moni 2026-11-26): the pyramid beside all four questions at once,
// each with how many answers it asks for, under one timer — the teams work through them in their own
// order. The answers follow one by one on their own slides; played alone, each question has its field (pyramid-solo.ts),
// unless the pyramid is kept by hand: then it is played on paper, as with teams.
import { type Round, pyramidAsks } from "@simeonts/quizzard-quiz-core/play";
import { type GameState, isSolo } from "../game/state.ts";
import { fitDown } from "../render/fit.ts";
import { h } from "../render/h.ts";
import { pyramidFigure } from "../render/rounds/pyramid.ts";
import type { PlayEnv, ViewEntry } from "./context.ts";
import { giveWay, leastSize, shareOf } from "./give-way.ts";
import { kicker, roundLine, viewRoot } from "./parts.ts";
import { pyramidFields, pyramidPanel } from "./pyramid-solo.ts";

/**
 * One question of the pyramid: its number as a gold block, its text and how many answers it asks for — played alone,
 * the field the answers are typed in, in that line's place.
 */
function line(env: PlayEnv, round: Round, index: number, field: HTMLElement | undefined): HTMLElement {
  const question = round.questions[index];
  const prompt = question?.prompt.trim() ?? "";
  return h("li", { class: "qp-pyramid-line", "data-pyramid-question": String(index + 1) },
    h("span", { class: "qp-pyramid-number", "aria-hidden": "true" }, String(index + 1)),
    h("span", { class: "qp-pyramid-words" },
      h("span", { class: "qp-pyramid-prompt" }, prompt === "" ? env.labels.emptyPrompt : prompt),
      field ?? h("span", { class: "qp-pyramid-asks" }, env.t("special.write", { count: pyramidAsks(index) }))));
}

/**
 * The lines under the questions: the rule about writing more answers than asked, and, played alone without fields (a
 * pyramid kept by hand, SOLO-SPEC §8 P8), what to do (E-04). Where the fields are, a question has exactly as many
 * answers as it asks for: the rule has nothing to say, and nothing is written on paper.
 */
function notes(env: PlayEnv, state: GameState, hasFields: boolean): HTMLElement[] {
  if (hasFields) return [];
  const rule = h("p", { class: "qp-pyramid-rule" }, env.t("special.overRule"));
  return isSolo(state) ? [rule, h("p", { class: "qp-pyramid-rule", "data-solo-paper": "" }, env.t("solo.onPaper"))] : [rule];
}

/** The smallest the questions are drawn at, against their normal size, when nothing around them is left to give way. */
const LIST_FIT_MIN = 0.25;

/** The parts of the pyramid's screen its fit works on. */
interface PyramidParts {
  readonly root: HTMLElement;
  /** The pyramid; it is drawn smaller together with the questions. */
  readonly figure: HTMLElement;
  /** The round's title, the questions and the rule: as high as the room they have. */
  readonly side: HTMLElement;
  /** The questions. */
  readonly list: HTMLElement;
}

/** Draws the questions, and the pyramid with them, at a size against their normal one. */
function drawAt({ root, list }: PyramidParts, fit: number): void {
  // "Write 2 answers" and a field keep the stage's least size and a finger's height all the same (`--qp-fit`,
  // styles/special.css: D-14 found the line at 3 real px).
  const sizes = [[root, "--qp-pyramid-fit"], [list, "zoom"], [list, "--qp-fit"]] as const;
  for (const [element, name] of sizes) {
    if (fit === 1) element.style.removeProperty(name);
    else element.style.setProperty(name, fit.toFixed(3));
  }
}

/**
 * Draws the four questions smaller, step by step, until all of them are in their place: over the row at the view's foot,
 * if there is one, and beside or under the pyramid. What stands around them gives way before a question is too small to
 * read.
 */
function fitQuestions(parts: PyramidParts): void {
  const { root, figure, side, list } = parts;
  const isCut = (): boolean => [root, figure, side].some((box) => box.scrollHeight > box.clientHeight + 1);
  const prompt = list.querySelector(".qp-pyramid-prompt");
  const readable = prompt === null ? 1 : shareOf(leastSize(root), prompt);
  giveWay(root, (isLast) => fitDown(isLast ? LIST_FIT_MIN : readable, (fit) => { drawAt(parts, fit); }, isCut));
}

/**
 * The pyramid with every question of the round at once. Played alone each question has a field that opens the entry
 * window (SOLO-SPEC §8 P1, P2); with the audience's window open those fields are in the host's panel (P7).
 */
export const pyramidView: ViewEntry = {
  id: "pyramid",
  tile: ({ env }) => ({ mark: env.t("tile.questions"), name: env.t("tile.questions") }),
  structure: (state) => (isSolo(state) ? "solo" : ""),
  stage: (context) => {
    const { env, round, clock } = context;
    if (!round) return { element: viewRoot("pyramid") };
    const solo = pyramidFields(context);
    const figure = h("div", { class: "qp-pyramid-figure", "aria-hidden": "true" }, pyramidFigure(round.questions.length, () => "current", env.t("special.pyramidName")));
    const top = h("div", { class: "qp-pyramid-top" }, kicker(...roundLine(env, round)), ...(clock ? [clock] : []));
    const list = h("ol", { class: "qp-pyramid-lines" }, ...round.questions.map((_, index) => line(env, round, index, solo?.fields[index])));
    const side = h("div", { class: "qp-pyramid-side" }, top, list, ...notes(env, context.state, solo !== null));
    const element = viewRoot("pyramid", figure, side);
    const layout = (): void => { fitQuestions({ root: element, figure, side, list }); };
    // Typing and the time running out change what the fields say (and a final one grows a line): the fit runs again then,
    // or the last field would end below the stage on a phone. Nothing here changes a field, so this never loops.
    return { element, layout, ...(solo ? { sync: (next: GameState) => { if (solo.sync(next)) layout(); } } : {}) };
  },
  panel: (context) => (context.round ? pyramidPanel(context, context.round) : null),
};
