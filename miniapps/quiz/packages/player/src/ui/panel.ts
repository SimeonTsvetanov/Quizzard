// The host panel (presenter mode): once the audience window is open, the host's window stops being
// the stage and becomes this — what the room sees now and what comes next (two small stages), the
// right answer before it is revealed, the timer, the screen's own controls (team names, score entry,
// the tiebreak). The way through the game is the player's one control bar, the same as under the
// stage (ui/bar.ts). Real size and the page's theme: it is a tool, not a slide.
import { peekNext } from "../game/step.ts";
import type { GameState } from "../game/state.ts";
import { h } from "../render/h.ts";
import { contextOf, type DrawnView, type PlayEnv } from "../views/context.ts";
import { heroesKey } from "../views/heroes.ts";
import { fallbackView } from "../views/index.ts";
import { fitNames } from "../views/name-fit.ts";
import { releaseWords } from "./bar-words.ts";
import type { Commands } from "./commands.ts";
import { createCover, createMediaCard } from "./panel-media.ts";
import { createBreakCard, createScoresCard, createTimerCard } from "./panel-tools.ts";
import { count, roundCount } from "../views/parts.ts";
import { shootPlace } from "../views/shootout-parts.ts";
import { replaceKeepingFocus } from "./screen-slot.ts";
import { createStage } from "./stage.ts";

/** A host panel. */
export interface Panel {
  readonly element: HTMLElement;
  update(state: GameState): void;
  /** Draws the game on show again (the heroes' code arrived): both previews, the screen's controls and the scores table. */
  redraw(): void;
  destroy(): void;
}

function card(title: string, name: string, ...children: (Node | string)[]): HTMLElement {
  return h("section", { class: "qp-card", "data-card": name }, h("h3", { class: "qp-card-title" }, title), ...children);
}

/** Where the game is: "Round 2/5 · History · Question 3/10" — or, outside a round, the screen's place in the game. */
function whereParts(env: PlayEnv, state: GameState): (Node | string)[] {
  const context = contextOf(env, state, { canEdit: false, clock: null });
  if (!context.round) return [count(env, state.index + 1, state.screens.length)];
  // The tiebreak has no place among the rounds: "Tiebreak · Question 2" (its place among the questions played).
  if (context.screen.shootout === true) return context.question ? [env.t("shootout.kicker", { n: shootPlace(state, context.screen) })] : [context.round.name];
  const parts: (Node | string)[] = [...roundCount(env, context.round), " · ", context.round.name];
  if (context.question) parts.push(" · ", `${env.t("question.word")} `, count(env, context.round.questions.indexOf(context.question) + 1, context.round.questions.length));
  return parts;
}

/** The answer card's content for the screen on show. */
function answerLines(env: PlayEnv, state: GameState): readonly HTMLElement[] {
  const context = contextOf(env, state, { canEdit: false, clock: null });
  const answer = (env.views.get(context.screen.screen) ?? fallbackView).answer?.(context) ?? null;
  if (answer === null || typeof answer === "string") return [h("p", { class: "qp-card-empty" }, answer ?? env.t("host.noAnswer"))];
  const lines = [h("p", { class: "qp-host-answer", "data-host-answer": "" }, answer.text === "" ? env.labels.emptyAnswer : answer.text)];
  // A tiebreak question has no points.
  if (answer.points !== "") lines.push(h("p", { class: "qp-host-points" }, answer.points));
  if (answer.explanation !== "") lines.push(h("p", { class: "qp-host-explanation" }, answer.explanation));
  // The host's own note: only ever here, in the host's window.
  if (answer.note !== "") lines.push(h("p", { class: "qp-host-note", "data-host-note": "" }, h("span", { class: "qp-host-note-label" }, env.t("host.note")), answer.note));
  return lines;
}

/** The screen's own controls, drawn again only when its structure changes. */
interface Controls {
  readonly element: HTMLElement;
  update(state: GameState): void;
  /** Draws the controls of the game shown last again, whatever their key. */
  redraw(): void;
  /** Drops the controls' view (its timers stop). */
  destroy(): void;
}

function createControls(env: PlayEnv): Controls {
  const element = h("div", { class: "qp-host-controls" });
  let drawn: { key: string; view: DrawnView | null } | null = null;
  let shown: GameState | null = null;
  const update = (state: GameState): void => {
    const before = shown;
    shown = state;
    const context = contextOf(env, state, { canEdit: true, clock: null, before });
    const entry = env.views.get(context.screen.screen) ?? fallbackView;
    const key = `${String(state.index)}:${entry.structure?.(state) ?? ""}:${heroesKey(env, state)}`;
    if (drawn?.key === key) {
      drawn.view?.sync?.(state);
      return;
    }
    const view = entry.panel?.(context) ?? null;
    drawn?.view?.destroy?.();
    element.hidden = view === null;
    replaceKeepingFocus(element, element, ...(view ? [view.element] : []));
    drawn = { key, view };
    fitNames(element);
  };
  // The teams' names are fitted again when the panel's width changes (views/name-fit.ts).
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => { fitNames(element); });
  observer?.observe(element);
  return {
    element,
    update,
    redraw() {
      if (shown === null) return;
      if (drawn) drawn = { ...drawn, key: "" };
      update(shown);
    },
    destroy() {
      observer?.disconnect();
      drawn?.view?.destroy?.();
      drawn = null;
    },
  };
}

/**
 * Creates the host panel.
 * @param env - the game's fixed parts
 * @param commands - what the media card's buttons do
 */
export function createPanel(env: PlayEnv, commands: Commands): Panel {
  const { t } = env;
  const now = createStage(env, { canEdit: false, isLive: false });
  const next = createStage(env, { canEdit: false, isLive: false });
  const where = h("p", { class: "qp-host-where", "data-host-where": "" });
  const timer = createTimerCard(env, commands);
  const scores = createScoresCard(env);
  const pause = createBreakCard(env, commands);
  const answer = card(t("host.answer"), "answer");
  const controls = createControls(env);
  const media = createMediaCard(env, commands);
  const cover = createCover(env);
  const body = h("div", { class: "qp-panel-body" },
    h("header", { class: "qp-panel-head" },
      h("div", { class: "qp-panel-titles" }, h("h2", { class: "qp-panel-title" }, env.file.quiz.name.trim() === "" ? t("title.unnamed") : env.file.quiz.name), where,
        // That the room's window is there (C-02): the panel stands only while it is; a window closed brings the stage back with a note.
        h("p", { class: "qp-host-where", role: "status", "data-host-link": "" }, t("host.connected")))),
    h("div", { class: "qp-panel-screens" }, card(t("host.now"), "now", now.element), card(t("host.next"), "next", next.element)),
    h("div", { class: "qp-panel-side" }, cover.element, timer.element, pause.element, media.element, answer),
    controls.element, scores.element);
  // The way through the game is the player's own control bar: the player puts it under this part (player.ts).
  const element = h("div", { class: "qp-panel", "data-panel": "" }, body);
  let shown: GameState | null = null;
  return {
    element,
    update(state) {
      shown = state;
      const upcoming = peekNext(state);
      now.show(state);
      next.show(upcoming);
      next.element.toggleAttribute("data-same", upcoming === state);
      where.replaceChildren(...whereParts(env, state));
      timer.update(state);
      scores.update(state);
      pause.update(state);
      answer.replaceChildren(h("h3", { class: "qp-card-title" }, t("host.answer")), ...answerLines(env, state));
      controls.update(state);
      media.update(state);
      cover.update(state);
    },
    redraw() {
      now.redraw();
      next.redraw();
      controls.redraw();
      // The scores table's heads (its key holds the heroes' arrival).
      if (shown) scores.update(shown);
    },
    destroy() {
      now.destroy();
      next.destroy();
      controls.destroy();
      releaseWords(body); // its own buttons: the bar under it is the player's, which goes on
    },
  };
}
