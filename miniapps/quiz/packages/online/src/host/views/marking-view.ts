// Where the marking stands (online SPEC B6, §4b; screens H4a, H4b, H5a–H5c): on the stage with one screen — the room sees
// it, so no keys are written there — as a view of the player's (`qp-view`, kicker and heading); in the host's panel with
// two screens — a card with the keys' line, beside the room's card; and meanwhile on the big screen "The quizmaster is
// checking the answers" with the teams' heroes.
import { h } from "@simeonts/quizzard-quiz-player/kit";
import { type HostWords, fill } from "../i18n/index.ts";
import type { HostMark } from "./host-ui.ts";
import { type MarkingBlock, type MarkingParts, markingBlock } from "./marking.ts";
import type { MarkingModel, MarkingTeam } from "./marking-model.ts";

/** A drawn marking view and how it follows the game. */
export type MarkingView = MarkingBlock;

/**
 * Draws the marking as the stage's view (one screen, H5a–H5c): the round over the heading, then the marking.
 * @param model - the marking on show
 * @param parts - the words, heads, marks and intents
 */
export function markingStage(model: MarkingModel, parts: MarkingParts): MarkingView {
  const { words } = parts;
  const kicker = h("p", { class: "qp-kicker" }, model.kicker);
  const heading = h("h1", { class: "qp-heading", "data-size": "l" });
  const block = markingBlock(model, { ...parts, showKeys: false });
  const element = h("div", { class: "qp-view qp-mark-view", "data-view": "mark" },
    h("header", { class: "qp-view-head" }, h("div", { class: "qp-view-titles" }, kicker, heading)),
    block.element);
  const update = (next: MarkingModel): void => {
    kicker.textContent = next.kicker;
    const title = next.points === null ? words.markHeading : words.pointsHeading;
    if (heading.textContent !== title) heading.textContent = title;
    block.update(next);
  };
  update(model);
  return { element, update };
}

/**
 * Draws the marking as the host panel's card (two screens, H4a): "Checking · Question 3 of 6", the keys' line.
 * @param model - the marking on show
 * @param parts - the words, heads, marks and intents
 */
export function markingCard(model: MarkingModel, parts: MarkingParts): MarkingView {
  const { words } = parts;
  const title = h("h3", { class: "qp-card-title" });
  const block = markingBlock(model, { ...parts, showKeys: true });
  const element = h("section", { class: "qp-card qp-mark-card", "aria-label": words.marking, "data-card": "marking" }, title, block.element);
  const update = (next: MarkingModel): void => {
    title.textContent = fill(words.markCard, { n: next.no, of: next.of });
    block.update(next);
  };
  update(model);
  return { element, update };
}

/** What the room's card says. */
export interface RoomFacts {
  /** Teams with a phone in the room. */
  readonly online: number;
  /** The PIN as shown ("482 913"). */
  readonly pin: string;
  /** Until when the room keeps the answers, as a time of day; left out = not said. */
  readonly until?: string | undefined;
}

/**
 * Draws the panel's card about the room beside the marking (H4a): how many teams are in, the PIN, until when.
 * @param facts - the room's facts
 * @param words - the host's words
 * @param mark - the page's marks; left out = none
 */
export function roomCard(facts: RoomFacts, words: HostWords, mark?: (name: HostMark) => SVGElement): HTMLElement {
  const line = (name: HostMark, text: string): HTMLElement => h("p", { class: "qp-room-line" }, ...(mark ? [mark(name)] : []), h("span", {}, text));
  return h("section", { class: "qp-card qp-room-card", "data-card": "room" },
    h("h3", { class: "qp-card-title" }, words.room),
    line("online", fill(words.roomOnline, { n: facts.online })),
    line("pin", `${words.pin} ${facts.pin}`),
    ...(facts.until === undefined ? [] : [h("p", { class: "qp-room-note" }, fill(words.roomUntil, { time: facts.until }))]));
}

/** What the big screen shows while the host marks. */
export interface CheckingParts {
  readonly words: HostWords;
  /** A team's hero figure, still; `null` = none (its name stands alone). */
  readonly figure: (team: MarkingTeam) => HTMLElement | null;
}

/**
 * Draws the big screen while the host marks in the panel (H4b): the round, "The quizmaster is checking the answers",
 * and the teams' heroes waiting with the room — never an answer.
 * @param model - the marking on show (its round and teams only are read)
 * @param parts - the words and the figures
 */
export function checkingStage(model: Pick<MarkingModel, "kicker" | "teams">, parts: CheckingParts): HTMLElement {
  const { words } = parts;
  const teams = model.teams.map((team) => h("li", { class: "qp-answered-team", title: team.name, "data-answered": "" },
    ...[parts.figure(team)].filter((figure) => figure !== null), h("span", { class: "qp-answered-name" }, team.name)));
  return h("div", { class: "qp-view qp-checking", "data-view": "checking" },
    h("p", { class: "qp-kicker" }, model.kicker),
    h("h1", { class: "qp-heading", "data-size": "m" }, words.checking),
    h("p", { class: "qp-sub" }, words.checkingSub),
    h("ol", { class: "qp-checking-teams" }, ...teams));
}
