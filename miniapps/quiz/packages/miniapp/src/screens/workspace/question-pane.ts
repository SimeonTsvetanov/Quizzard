// A question in the workspace: its form in the middle — kind, question, file, how it is answered, the answers — with one
// button at its foot that goes on, and at the right the slide as the teams will see it with what is rarely set under it.
// The parts are the editor's own (question-parts.ts); this file only says where each stands.
import type { Question } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { iconButton } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { updateHold } from "../../dom/update-hold.ts";
import { canShow } from "../../ui-registry.ts";
import { emptyState } from "../common.ts";
import { guidedHeading, isGuided } from "../editor-guide.ts";
import { neighbour } from "../editor-head.ts";
import { createHeldMedia } from "../held-media.ts";
import { liveSlide } from "../live-slide.ts";
import { type CardPlace, placeOf } from "../question-moves.ts";
import { questionParts } from "../question-parts.ts";
import { questionMore } from "../row-menu.ts";
import type { Desk } from "./desk.ts";
import { formFoot } from "./form-foot.ts";
import { fitOptions } from "./fit-options.ts";
import { type Pane, createRefresh } from "./pane.ts";
import { questionRows } from "./question-rows.ts";
import { selectQuestion } from "./selection.ts";

/** "Question 2 of 6", the questions before and after it, and its "⋯". */
function formHead(app: App, place: CardPlace): HTMLElement {
  const { t } = app;
  const title = h("h2", { class: "quiz-desk-title", id: "quiz-editor-title", tabindex: "-1", "data-screen-title": "" }, t("editor.title", { n: place.index + 1 }), " ", h("span", { class: "quiz-desk-of", "data-editor-where": "" }, t("editor.of", { total: place.round.questions.length })));
  const arrow = (mark: "left" | "right", hook: string, by: number): HTMLButtonElement => {
    const button = iconButton(mark, t(by < 0 ? "editor.previous" : "editor.next"), { [hook]: "" });
    const to = neighbour(place, by);
    button.disabled = to === undefined;
    button.addEventListener("click", () => { if (to !== undefined) selectQuestion(app, to, `[${hook}]`); });
    return button;
  };
  const more = iconButton("more", t("question.more", { n: place.index + 1 }), { "data-form-more": "", "aria-haspopup": "dialog" });
  more.addEventListener("click", () => { questionMore(app, place.question.id, more); });
  return h("div", { class: "quiz-desk-form-head" }, title, arrow("left", "data-editor-previous", -1), arrow("right", "data-editor-next", 1), more);
}

/** What the pane shows of a question, by reference: when any of these is another object, it was changed from outside. */
function snapshotOf(app: App, questionId: string): readonly unknown[] {
  const now = placeOf(app, questionId);
  if (!now) return [];
  const { quiz, round, question, index } = now;
  const ids = [question.media, question.answerMedia, question.music].map((file) => file?.id);
  return [question, index, round.id, round.kind, round.defaults, round.questions.length, quiz.rounds.length, ...ids.map((id) => app.current?.media.find((entry) => entry.id === id))];
}

/** Holds updates off while something of this visit would be lost by a reload: the guide's heading, answers kept under another answer type. */
function visitHold(app: App, questionId: string): { sync(): void; release(): void } {
  let release: (() => void) | null = null;
  return {
    sync() {
      const isHeld = isGuided(app, questionId) || app.view.drafts.size > 0;
      if (isHeld) release ??= updateHold(app.context)();
      else this.release();
    },
    release() {
      release?.();
      release = null;
    },
  };
}

/** A question of a kind this version cannot edit: kept exactly as it is (SPEC §3.3), and said so. */
function unsupported(app: App): HTMLElement {
  return emptyState({ icon: "unknown", title: app.t("question.unsupported"), text: app.t("editor.unsupportedText") });
}

/**
 * Draws a question's pane.
 * @param desk - what the workspace's parts share
 * @param question - the selected question
 */
export function questionPane(desk: Desk, { id }: Question): Pane {
  const { app } = desk;
  const { t } = app;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, desk.signal]);
  const middle = h("form", { class: "quiz-desk-form", novalidate: "", "aria-labelledby": "quiz-editor-title" });
  const side = h("div", { class: "quiz-desk-side", "data-scroller": "" });
  middle.addEventListener("submit", (event) => { event.preventDefault(); });
  const media = createHeldMedia(updateHold(app.context), side, signal);
  const live = liveSlide(app, id, media);
  live.reveal.classList.add("quiz-desk-reveal");
  live.reveal.prepend(icon("eye", 18));
  const hold = visitHold(app, id);
  const foot = formFoot(desk, id);
  // Ends what the last drawing listens to (a paste into its media picker).
  let parts = new AbortController();
  let rows: ReturnType<typeof questionRows> | null = null;
  const edited = (): void => {
    live.refresh();
    rows?.update();
    refresh.seen();
    desk.follow();
  };
  const draw = (): void => {
    const place = placeOf(app, id);
    if (!place) return;
    parts.abort();
    parts = new AbortController();
    hold.sync();
    live.refresh();
    foot.update();
    if (!canShow(place.question, app.ui)) {
      middle.replaceChildren(formHead(app, place), unsupported(app), foot.element);
      side.replaceChildren();
      return;
    }
    const made = questionParts(app, place, { signal: AbortSignal.any([parts.signal, signal]), onEdit: edited });
    rows = questionRows(desk, { questionId: id, parts: made, onEdit: edited });
    if (made.answer) fitOptions(made.answer, parts.signal);
    const body = [isGuided(app, id) ? guidedHeading(app) : null, made.kind, made.prompt, made.wanted, made.file, made.answerType, made.answer].filter((part) => part !== null);
    middle.replaceChildren(formHead(app, place), h("div", { class: "quiz-desk-form-body", "data-scroller": "" }, ...body), foot.element);
    side.replaceChildren(h("figure", { class: "quiz-desk-slide", "data-live": "" }, live.stage, h("figcaption", { class: "quiz-desk-caption" }, h("span", {}, t("desk.caption")), live.reveal)), rows.element);
  };
  const refresh = createRefresh({ boxes: [middle, side], signal, snapshot: () => snapshotOf(app, id), draw });
  return {
    middle, side,
    update: refresh.update,
    follow: foot.update,
    go: foot.go,
    stop() {
      controller.abort();
      parts.abort();
      media.stop();
      hold.release();
    },
  };
}
