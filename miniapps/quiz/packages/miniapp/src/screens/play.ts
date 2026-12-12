// Play (SPEC F11, §6): the quiz played right here, by the same player as the exported page — so the
// author can try a quiz without exporting it. The screen is the full window; the player itself is
// loaded when the screen opens (play/run.ts) and stopped when another screen is drawn.
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { up } from "./common.ts";
import { showStageTip } from "./stage-tip.ts";

/**
 * Draws the Play screen of the open quiz and starts the player in it.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 */
export function playScreen(app: App, quiz: Quiz): HTMLElement {
  const { t } = app;
  const name = quiz.name.trim() === "" ? t("quiz.unnamed") : quiz.name;
  // The player makes this element its own (classes, layout); the box around it gives it the window.
  const root = h("div", {}, h("p", { class: "quiz-play-wait", role: "status" }, t("play.loading")));
  const screen = h("section", { class: "quiz-play", "aria-labelledby": "quiz-play-title", "data-screen": "play", "data-immersive": "" },
    h("h1", { class: "visually-hidden", id: "quiz-play-title", tabindex: "-1", "data-screen-title": "" }, t("play.title", { name })),
    h("div", { class: "quiz-play-root" }, root));
  let stop: (() => void) | null = null;
  let stopTip: (() => void) | null = null;
  let isLeft = false;
  app.view.cleanup = () => {
    isLeft = true;
    stopTip?.();
    stop?.();
  };
  const media = app.current?.media ?? [];
  // "Play from here" names a round or a question once: a reload of the Play screen continues the game where it is.
  const from = app.route.screen === "play" ? app.route.from : undefined;
  if (from !== undefined) app.nav.replace({ screen: "play", quiz: quiz.id });
  // D-10: the browser's or the phone's Back in the middle of a game asks like ✕ (the player's `back`). The game's entry is
  // written again at once, so the page stays on the game while it asks; "Leave" goes back as ✕ does, and a second Back
  // while it asks leaves at once. The player's open dialog (its menu, a question) closes first and the game stays.
  let isLeaving = false;
  /** The question on show, by its answer: an older question's answer that settles late (a dialog's `close` event comes a task after it closed) must not end a newer one. */
  let asking: Promise<boolean> | null = null;
  const exit = (): void => {
    isLeaving = true;
    up(app);
  };
  void import("../play/run.ts").then(({ startPlay }) => {
    if (isLeft || app.signal.aborted) return;
    root.replaceChildren();
    const started = startPlay(app, quiz, media, root, exit, from);
    stop = started.stop;
    app.view.holdTraverse = () => {
      // Still asking while its question is on screen: the answer may settle a moment after the dialog has closed.
      const isAsking = asking !== null && root.querySelector('dialog[data-dialog="confirm"][open]') !== null;
      if (isLeaving || isAsking || isLeft) return false;
      app.nav.push(app.route);
      const answer = started.back();
      asking = answer;
      void answer.then((shouldLeave) => {
        if (asking === answer) asking = null;
        if (shouldLeave && !isLeft) exit();
      });
      return true;
    };
    // The wizard's first-game bubble (shown once per device), once the stage is there to float over.
    stopTip = showStageTip(app, screen, root);
  }).catch(() => {
    if (!isLeft) root.replaceChildren(h("p", { class: "quiz-play-wait", role: "alert" }, t("play.failed")));
  });
  return screen;
}
