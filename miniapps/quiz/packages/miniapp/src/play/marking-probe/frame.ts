// The player's frame around the marking probe (e2e build only; online PLAN ON-07a): the real stage of the player
// (`createStage`, fitted to its box like a game's) with a view registry that shows the probe's view, the control bar
// built from the player's own buttons and words in the order of `createBar`, and the host panel's parts (head, cards)
// as the player draws them — so the pictures compare the marking view in the place it will stand.
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { type DrawnView, type ExtensionFace, type PlayEnv, type ViewEntry, barButton, h, icon } from "@simeonts/quizzard-quiz-player/kit";
import { type Stage, createCast, createEnv, createGame, createStage } from "@simeonts/quizzard-quiz-player/lab";
import { heroes } from "../heroes.ts";
import type { ProbeLang } from "./fixtures.ts";

/** A quiz of one round in the probe's language: the stage's words and labels come from it. */
function probeFile(lang: ProbeLang): QuizFile {
  const round = { id: "r1", kind: "standard", name: "R", defaults: { seconds: 0, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions: [{ id: "q1", kind: "text", prompt: "?", answer: { type: "open", text: "!" } }] };
  return { format: "quizzard-quiz", version: 1, media: [], quiz: { id: "probe", name: "Probe", createdAt: "2026-12-15T00:00:00.000Z", updatedAt: "2026-12-15T00:00:00.000Z", language: lang, settings: { teams: 2 }, rounds: [round] } };
}

/**
 * Returns the player's environment for the probe's language, with the heroes.
 * @param lang - the language
 */
export function probeEnv(lang: ProbeLang): PlayEnv {
  return createEnv({ file: probeFile(lang), dispatch: () => undefined, cast: createCast(heroes) });
}

/**
 * Draws a view on a stage of the player: live (the room's) or a preview (the panel's card).
 * @param env - the environment
 * @param view - the view; drawn once, it follows the probe by itself
 * @param isLive - the live stage, or a preview
 */
export function stageWith(env: PlayEnv, view: DrawnView, isLive: boolean): Stage {
  const entry: ViewEntry = { id: "marking-probe", stage: () => view, structure: () => "marking-probe" };
  const stage = createStage({ ...env, views: { register: () => undefined, get: () => entry, has: () => true, list: () => [entry] } }, { canEdit: isLive, isLive });
  stage.show(createGame(env.file, { teamName: (n) => `Team ${String(n)}` }));
  return stage;
}

/** The bar's main button and how its face is set. */
export interface ProbeBar {
  readonly element: HTMLElement;
  setFace(face: ExtensionFace): void;
}

/**
 * Draws the control bar as the player does (`createBar`): leave · back, forward, timer, restart · the main button ·
 * mute, black screen, scores, audience window, full screen, menu. Only the main button does something here.
 * @param env - the words
 * @param onNext - the main button's press
 */
export function probeBar(env: PlayEnv, onNext: () => void): ProbeBar {
  const { t } = env;
  const none = (): void => undefined;
  const off = (button: HTMLButtonElement): HTMLButtonElement => { button.setAttribute("aria-disabled", "true"); return button; };
  const next = barButton("right", t("control.next"), onNext, { "data-control": "next", "data-words": "", "data-primary": "" });
  const start = h("div", { class: "qp-bar-group qp-bar-start" },
    barButton("x", t("control.exit"), none, { "data-control": "exit" }), barButton("left", t("control.back"), none, { "data-control": "back" }),
    barButton("right", t("control.forward"), none, { "data-control": "forward" }), off(barButton("play", t("control.start"), none, { "data-control": "timer" })),
    off(barButton("reset", t("control.reset"), none, { "data-control": "reset" })));
  const end = h("div", { class: "qp-bar-group qp-bar-end" },
    barButton("mute", t("control.mute"), none, { "data-control": "mute", "aria-pressed": "false" }), barButton("black", t("control.black"), none, { "data-control": "black", "aria-pressed": "false" }),
    barButton("scores", t("control.scores"), none, { "data-control": "scores" }), barButton("audience", t("control.audience"), none, { "data-control": "audience", "aria-pressed": "false" }),
    barButton("fullscreen", t("control.fullscreen"), none, { "data-control": "fullscreen" }), barButton("menu", t("control.menu"), none, { "data-control": "menu" }));
  const element = h("div", { class: "qp-bar", role: "toolbar", "aria-label": t("host.title") }, start, next, end);
  return {
    element,
    setFace: (face) => {
      next.replaceChildren(icon(face.icon, 22), h("span", { class: "qp-bar-words", "aria-hidden": "true" }, face.text));
      next.setAttribute("aria-label", face.text);
      next.title = face.text;
      if (face.off === true) next.setAttribute("aria-disabled", "true");
      else next.removeAttribute("aria-disabled");
    },
  };
}

/**
 * Puts the player's root together: the stage box and the bar (one screen), or the panel and the bar (two screens), or
 * the stage alone (the audience's window).
 * @param env - the language
 * @param mode - the window
 * @param parts - what goes in
 */
export function playerRoot(env: PlayEnv, mode: "stage" | "panel" | "audience", parts: readonly HTMLElement[]): HTMLElement {
  const role = mode === "audience" ? "audience" : "host";
  const player = h("div", { class: "qp-player", "data-role": role, ...(mode === "audience" ? {} : { "data-mode": mode }), lang: env.lang }, ...parts);
  return h("div", { class: "quiz-play" }, h("div", { class: "quiz-play-root" }, player));
}

/**
 * Draws the host panel around its cards (two screens, H4a): the quiz's name, where the game is, that the audience's
 * window is open (with the button that closes it), then the cards; the bar under it.
 * @param env - the words
 * @param where - the line under the name
 * @param cards - the panel's cards: the marking first, then the side's
 * @param bar - the control bar
 */
export function panelOf(env: PlayEnv, where: string, cards: { readonly main: HTMLElement; readonly side: readonly HTMLElement[] }, bar: HTMLElement): HTMLElement {
  const { t } = env;
  const close = barButton("audience", t("control.closeAudience"), () => undefined, { "data-control": "audience", "data-words": "", "aria-pressed": "true" });
  const head = h("header", { class: "qp-panel-head" },
    h("div", { class: "qp-panel-titles" }, h("h2", { class: "qp-panel-title" }, "Куиз вечер в „Ъгъла“"), h("p", { class: "qp-host-where" }, where), h("p", { class: "qp-host-where", role: "status" }, t("host.connected"))),
    close);
  const body = h("div", { class: "qp-panel-body" }, head, cards.main, h("div", { class: "qp-panel-side" }, ...cards.side));
  return h("div", { class: "qp-panel", "data-panel": "" }, body, bar);
}

/**
 * The panel's card of what the big screen shows, with its preview stage.
 * @param env - the words
 * @param stage - the preview
 */
export function nowCard(env: PlayEnv, stage: Stage): HTMLElement {
  return h("section", { class: "qp-card", "data-card": "now" }, h("h3", { class: "qp-card-title" }, env.t("host.now")), stage.element);
}
