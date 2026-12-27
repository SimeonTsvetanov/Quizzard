// The foot of the outline, always in sight: "+ Round" opens the round chooser (which also adds the tiebreak questions), "With
// AI" a short menu of what an assistant can write here. A quiz with no room for a round says so in the place of "+ Round".
import { MAX_ROUNDS, type Quiz, type Round, canAddQuestion, canAddRound, isApart, missingTiebreak, shapeOf } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { labelButton } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import type { SheetItem } from "../../dom/sheet.ts";
import { openAiLazily } from "../ai-door.ts";
import { shownRoundName } from "../round-name.ts";
import type { Desk, DeskPart } from "./desk.ts";
import { selectedRound } from "./selection.ts";

/**
 * Opens the round chooser beside the button that was pressed; says so when its code cannot be fetched.
 * @param app - the mounted creator
 * @param anchor - the button
 */
export function openRoundChooser(app: App, anchor: HTMLElement): void {
  void import("../round-chooser.ts").then(({ chooseRoundKind }) => { if (!app.signal.aborted) chooseRoundKind(app, anchor); }).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
  });
}

/** Whether an assistant can write questions into this round: a free one with room. */
function takesQuestions(app: App, round: Round | undefined): round is Round {
  return round !== undefined && !isApart(round, app.env.registries.rounds) && !shapeOf(round, app.env.registries) && canAddQuestion(round);
}

/** What an assistant can write into the quiz as it is now. */
function aiItems(app: App, quiz: Quiz): SheetItem[] {
  const { t } = app;
  const round = selectedRound(app);
  const open = (kind: "round" | "questions" | "tiebreak", roundId?: string) => (): undefined => {
    void openAiLazily(app, kind, roundId === undefined ? {} : { roundId });
    return undefined;
  };
  // A tiebreak with all its shootout needs can still be given more: asked for only while it is the round that is open.
  const isTiebreakOpen = round !== undefined && isApart(round, app.env.registries.rounds) && canAddQuestion(round);
  return [
    ...(takesQuestions(app, round) ? [{ label: t("desk.aiQuestions", { name: shownRoundName(app, quiz, round) }), icon: "plus" as const, hook: "data-ai-open-questions", isWrapped: true, run: open("questions", round.id) }] : []),
    { label: t("ai.addRound"), icon: "round", hook: "data-ai-open-round", isOff: !canAddRound(quiz), run: open("round") },
    ...(missingTiebreak(quiz, app.env.registries) > 0 || isTiebreakOpen ? [{ label: t("ai.addTiebreak"), icon: "tiebreak" as const, hook: "data-ai-open-tiebreak", run: open("tiebreak") }] : []),
  ];
}

/** Opens the "With AI" menu beside its button. */
function openAiMenu(app: App, anchor: HTMLElement): void {
  void import("../../dom/sheet.ts").then(({ openSheet }) => {
    const quiz = app.current?.quiz;
    if (app.signal.aborted || !quiz) return;
    openSheet({ host: app.host, title: app.t("desk.withAi"), items: aiItems(app, quiz), closeLabel: app.t("menu.close"), anchor });
  }).catch(() => { if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" }); });
}

/**
 * Draws the foot of the outline.
 * @param desk - what the workspace's parts share
 */
export function outlineFoot({ app }: Desk): DeskPart {
  const { t } = app;
  const add = labelButton("plus", t("desk.addRound"), { class: "button", "data-add-round": "" });
  add.addEventListener("click", () => { openRoundChooser(app, add); });
  const ai = labelButton("ai", t("desk.withAi"), { class: "button", "data-ai-menu": "", "aria-haspopup": "dialog" });
  ai.addEventListener("click", () => { openAiMenu(app, ai); });
  const full = h("p", { class: "quiz-hint quiz-desk-full" }, t("round.limit", { max: MAX_ROUNDS }));
  const element = h("div", { class: "quiz-desk-outline-foot" }, full, h("div", { class: "quiz-desk-foot-buttons" }, add, ai));
  return {
    element,
    update() {
      const quiz = app.current?.quiz;
      if (!quiz) return;
      const hasRoom = canAddRound(quiz);
      full.hidden = hasRoom;
      add.hidden = !hasRoom;
      // In a quiz without a round the middle asks for the first one: nothing here to say it twice.
      element.hidden = quiz.rounds.length === 0;
    },
  };
}
