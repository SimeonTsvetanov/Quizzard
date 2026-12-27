// The question editor of the phone's steps (SPEC §4 screen 4; below 1100 px, the workspace shows the same parts beside the
// rounds), top to bottom: kind chips → the question text → the kind's own fields → answer type → the answer → time and
// points → explanation → host note, and at the end what can be done with the whole question. It saves as you type; typing
// never rebuilds the form. The live slide stands next to the form on a wide screen, behind the "Preview" switch on a phone.
import { type Quiz, canAddQuestion, canRemoveQuestion, shapeOf } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { updateHold } from "../dom/update-hold.ts";
import { createHeldMedia } from "./held-media.ts";
import { canShow } from "../ui-registry.ts";
import { roundKindName } from "../round-kinds-ui.ts";
import { backLink, emptyState, up } from "./common.ts";
import { editorHead, step } from "./editor-head.ts";
import { type LiveSlide, liveSlide } from "./live-slide.ts";
import { missingNote } from "./missing-note.ts";
import { timingFields } from "./editor-timing.ts";
import { type CardPlace, duplicate, edit, placeOf, remove } from "./question-moves.ts";
import { questionParts } from "./question-parts.ts";
import { newQuestion } from "./round.ts";
import { keepBarRoom } from "./bar-room.ts";
import { finishGuide, guidedHeading, isGuided, leftGuide, moreSettings } from "./editor-guide.ts";

/** At the end of the form: the whole question duplicated or deleted (the card's own moves, with its Undo) — or, in a special round, why not. */
function ending(app: App, { question, index, round }: CardPlace): HTMLElement {
  const { t, env } = app;
  if (shapeOf(round, app.env.registries)) return h("p", { class: "quiz-hint quiz-form-end", "data-question-fixed": "" }, t("roundKind.keptHere", { round: roundKindName(app, round.kind) }));
  const copy = labelButton("copy", t("editor.duplicate"), { class: "button", "data-editor-duplicate": "" });
  copy.disabled = !canAddQuestion(round);
  copy.addEventListener("click", () => {
    const made = duplicate(app, question.id);
    if (made === undefined) return;
    edit(app, made, "replace", '[data-focus="prompt"]');
    app.context.shell.toast(t("editor.duplicated", { n: index + 2 }));
  });
  const trash = labelButton("trash", t("editor.delete"), { class: "button button--destructive", "data-editor-delete": "" });
  trash.addEventListener("click", () => { remove(app, question.id, () => { up(app); }); });
  // The tiebreak keeps its last question (core `minQuestions`): the button stays, off, with why.
  trash.disabled = !canRemoveQuestion(round, env.registries);
  const end = h("div", { class: "quiz-form-end" }, copy, trash);
  return trash.disabled ? h("div", {}, end, h("p", { class: "quiz-hint", "data-tiebreak-keep-one": "" }, t("tiebreak.keepOne"))) : end;
}

/**
 * The form: every part of the question, in the order it is thought of — in the guided start's simple form the wizard's
 * heading first and everything after the answer folded under "More settings" (editor-guide.ts).
 */
function form(app: App, place: CardPlace, live: LiveSlide, signal: AbortSignal): HTMLElement {
  const { id } = place.question;
  const missing = missingNote(app, id);
  const parts = questionParts(app, place, { signal, onEdit: () => { live.refresh(); missing.update(); } });
  const core = [parts.prompt, parts.wanted, parts.file, parts.answerType, parts.answer];
  const rest = [timingFields(app, id, live.refresh), parts.music, parts.explanation, parts.answerWanted, parts.answerFile, parts.note, ending(app, place)];
  const all = isGuided(app, id) ? [missing.element, guidedHeading(app), parts.kind, ...core, moreSettings(app, rest)] : [missing.element, parts.kind, ...core, ...rest];
  const element = h("form", { class: "quiz-form quiz-panel", novalidate: "" }, ...all.filter((part) => part !== null));
  element.addEventListener("submit", (event) => { event.preventDefault(); });
  return element;
}

/** Done, and at once a new question in the same round — or, when the round is full, just Done with the reason. */
function addAnother(app: App, place: CardPlace): void {
  const now = placeOf(app, place.question.id) ?? place;
  if (canAddQuestion(now.round)) newQuestion(app, now.round.id, "replace");
  else up(app);
}

/** The bar that stays at the bottom: the phone's "Preview" switch, "Add another" (not in the guided start's simple form) and "Done". */
function bar(app: App, live: HTMLElement, place: CardPlace | null): HTMLElement {
  const { t, view } = app;
  const words = (): string => t(view.isLiveOpen ? "editor.previewHide" : "editor.preview");
  const toggle = labelButton(view.isLiveOpen ? "check" : "eye", words(), { class: "button quiz-toggle quiz-narrow-only", "aria-pressed": String(view.isLiveOpen), "data-live-toggle": "" });
  toggle.addEventListener("click", () => {
    view.isLiveOpen = !view.isLiveOpen;
    toggle.setAttribute("aria-pressed", String(view.isLiveOpen));
    toggle.querySelector("span")?.replaceChildren(words());
    toggle.querySelector("svg")?.replaceWith(icon(view.isLiveOpen ? "check" : "eye"));
    live.toggleAttribute("data-open", view.isLiveOpen);
  });
  const done = labelButton("check", t("done"), { class: "button button--primary", "data-done": "" });
  const isSimple = place !== null && isGuided(app, place.question.id);
  done.addEventListener("click", () => { if (isSimple) finishGuide(app); else up(app); });
  const box = h("div", { class: "quiz-editor-bar" }, toggle);
  if (place && !isSimple && canAddQuestion(place.round)) {
    const another = labelButton("plus", t("editor.another"), { class: "button", title: t("editor.anotherHint"), "data-add-another": "" });
    another.addEventListener("click", () => { addAnother(app, place); });
    box.append(another);
  }
  box.append(done);
  return box;
}

/** The editor's keys (UX review T1): Ctrl/Cmd+Enter = done and the next new question; Alt+↑/↓ = the previous or next question. */
function keys(app: App, screen: HTMLElement, place: CardPlace): void {
  screen.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      // The simple form has no "Add another": the keys are its "Done".
      if (isGuided(app, place.question.id)) finishGuide(app);
      else addAnother(app, place);
    } else if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      step(app, placeOf(app, place.question.id) ?? place, event.key === "ArrowUp" ? -1 : 1);
    }
  });
}

/**
 * Draws the editor of the question in `app.route`.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 */
export function editorScreen(app: App, quiz: Quiz): HTMLElement {
  const { t } = app;
  const questionId = app.route.screen === "editor" ? app.route.question : "";
  const place = placeOf(app, questionId);
  const screen = h("section", { class: "quiz-screen quiz-editor", "aria-labelledby": "quiz-editor-title", "data-screen": "editor" });
  if (!place) {
    screen.append(backLink(quiz.name, () => { up(app); }), emptyState({ icon: "alert", title: t("editor.goneTitle"), text: t("editor.goneText") }));
    return screen;
  }
  const guided = isGuided(app, questionId) ? app.view.guided : null;
  const head = editorHead(app, place, guided !== null);
  if (!canShow(place.question, app.ui)) {
    // Kept exactly as it is (SPEC §3.3): this version cannot edit it, and saving never loses it.
    screen.append(head, emptyState({ icon: "unknown", title: t("question.unsupported"), text: t("editor.unsupportedText") }), bar(app, h("div"), null));
    return screen;
  }
  // What the editor starts outside its own elements — a playing clip, the paste listener — ends with it.
  const controller = new AbortController();
  const media = createHeldMedia(updateHold(app.context), screen, controller.signal);
  // What lives in this editor visit only holds automatic updates off while it is on show (DECISIONS 2026-12-15): the
  // guide's simple form (a reload shows the full editor and keeps a blank question) and the answers typed under another
  // answer type (`drafts`: switching back after a reload would find them gone).
  const releaseHold = guided !== null || app.view.drafts.size > 0 ? updateHold(app.context)() : null;
  app.view.cleanup = () => {
    controller.abort();
    media.stop();
    releaseHold?.();
    if (guided) leftGuide(app, guided);
  };
  keepBarRoom(screen, AbortSignal.any([controller.signal, app.signal]));
  const live = liveSlide(app, questionId, media);
  const preview = h("aside", { class: "quiz-live", "aria-label": t("editor.live"), "data-live": "" }, h("p", { class: "quiz-label" }, t("editor.live")), live.stage, live.reveal);
  preview.toggleAttribute("data-open", app.view.isLiveOpen);
  keys(app, screen, place);
  // The live slide and the bar are one side column on a wide screen (the slide, and right under it "Add
  // another" and "Done" — always in view); on a phone the column dissolves: slide on top, bar at the bottom.
  const side = h("div", { class: "quiz-editor-side" }, preview, bar(app, preview, place));
  screen.append(head, h("div", { class: "quiz-editor-body" }, form(app, place, live, controller.signal), side));
  return screen;
}
