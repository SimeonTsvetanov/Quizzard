// A card's "More" list (lazy: loaded with the first press, with the sheet it is shown in): what can
// be done with a question or a round besides the buttons on its card — preview, play from here, to
// the top or the bottom, to another round. A compact row has no buttons of its own, so its list also
// carries move up/down, duplicate and delete.
import { type Question, type Quiz, type Round, canRemoveQuestion, canReorder, isApart, shapeOf } from "@simeonts/quizzard-quiz-core";
import { roundKindName } from "../round-kinds-ui.ts";
import type { App } from "../app/state.ts";
import { type SheetItem, openSheet } from "../dom/sheet.ts";
import { questionName } from "./common.ts";
import { shownRoundName } from "./round-name.ts";

/** What a question's list can do; the card gives the moves. */
export interface QuestionMenuOptions {
  readonly quiz: Quiz;
  readonly round: Round;
  readonly question: Question;
  readonly index: number;
  /** The row has no buttons of its own: the list carries them. */
  readonly isCompact: boolean;
  readonly move: (to: number) => void;
  readonly moveToRound: (roundId: string) => void;
  readonly duplicate: () => void;
  readonly remove: () => void;
  readonly preview: () => void;
  readonly playFrom: () => void;
  /** The button pressed: on a wide window the list opens beside it (dom/sheet.ts). */
  readonly anchor?: HTMLElement;
}

/** What a round's list can do. */
export interface RoundMenuOptions {
  readonly quiz: Quiz;
  readonly round: Round;
  readonly index: number;
  /** The row has no buttons of its own: the list carries them. */
  readonly isCompact: boolean;
  readonly move: (to: number) => void;
  readonly duplicate: () => void;
  readonly remove: () => void;
  /** `null` for a round without questions: there is nothing to show or play. */
  readonly preview: (() => void) | null;
  readonly playFrom: (() => void) | null;
  /** The button pressed: on a wide window the list opens beside it (dom/sheet.ts). */
  readonly anchor?: HTMLElement;
}

/** The sheet's anchor, when the list was opened from a row's button. */
function beside({ anchor }: { readonly anchor?: HTMLElement }): { readonly anchor?: HTMLElement } {
  return anchor === undefined ? {} : { anchor };
}

/** A line's action that closes the sheet when done. */
const run = (action: () => void) => (): undefined => {
  action();
  return undefined;
};

/** "Move up" and "Move down", for a row without those buttons. */
function steps(app: App, index: number, last: number, move: (to: number) => void): SheetItem[] {
  const { t } = app;
  return [
    { label: t("menu.up"), icon: "up", hook: "data-move-up", isOff: index === 0, run: run(() => { move(index - 1); }) },
    { label: t("menu.down"), icon: "down", hook: "data-move-down", isOff: index === last, run: run(() => { move(index + 1); }) },
  ];
}

/** "To the top" and "To the bottom", each only where it changes something. */
function ends(app: App, index: number, last: number, move: (to: number) => void): SheetItem[] {
  const { t } = app;
  return [
    { label: t("menu.top"), icon: "top", hook: "data-move-top", isOff: index === 0, run: run(() => { move(0); }) },
    { label: t("menu.bottom"), icon: "bottom", hook: "data-move-bottom", isOff: index === last, run: run(() => { move(last); }) },
  ];
}

/**
 * The rounds of the quiz as a list to pick from; the question's own round is marked and cannot be
 * chosen, nor can a special round, whose questions are fixed (it says which kind it is).
 */
function roundItems(app: App, options: QuestionMenuOptions): SheetItem[] {
  // The tiebreak (last) has no number: it is not a round of the flow.
  return options.quiz.rounds.map((round, index) => ({
    label: isApart(round, app.env.registries.rounds) ? shownRoundName(app, options.quiz, round) : `${String(index + 1)}. ${shownRoundName(app, options.quiz, round)}`,
    hook: "data-pick-round",
    isCurrent: round === options.round,
    isOff: round === options.round || shapeOf(round, app.env.registries) !== undefined,
    ...(shapeOf(round, app.env.registries) ? { detail: roundKindName(app, round.kind) } : {}),
    run: run(() => { options.moveToRound(round.id); }),
  }));
}

/**
 * Opens the list of a question.
 * @param app - the mounted creator
 * @param options - the question, its place and its moves
 */
export function openQuestionMenu(app: App, options: QuestionMenuOptions): void {
  const { t } = app;
  const { index, round, quiz } = options;
  const n = index + 1;
  const last = round.questions.length - 1;
  // A tiebreak question is played only after a tie, never from here (TIEBREAK-PLAN §1.3).
  const items: SheetItem[] = [
    { label: t("menu.preview"), icon: "eye", hook: "data-preview", run: run(options.preview) },
    ...(isApart(round, app.env.registries.rounds) ? [] : [{ label: t("menu.playFrom"), icon: "play" as const, hook: "data-play-from", run: run(options.playFrom) }]),
  ];
  // A special round keeps its questions (SPEC §10): no moves out, no copies or deletes, and — in a Golden pyramid — no moves at all.
  // The tiebreak keeps its last question: it cannot be deleted or moved out, but it can be copied.
  const isFixed = shapeOf(round, app.env.registries) !== undefined;
  const canRemove = canRemoveQuestion(round, app.env.registries);
  const canMove = canReorder(round, app.env.registries);
  if (options.isCompact && canMove) items.push(...steps(app, index, last, options.move));
  if (canMove) items.push(...ends(app, index, last, options.move));
  const sheet = openSheet({ host: app.host, title: questionName(app, options.question, n), items: [], closeLabel: t("menu.close"), ...beside(options) });
  if (quiz.rounds.length > 1 && canRemove) {
    items.push({
      label: t("menu.toRound"), icon: "round", hook: "data-move-round-menu",
      run: () => {
        sheet.show({ title: t("menu.pickRound", { n }), items: roundItems(app, options) });
        return "stay";
      },
    });
  }
  if (options.isCompact && !isFixed) {
    items.push(
      { label: t("menu.duplicate"), icon: "copy", hook: "data-duplicate", run: run(options.duplicate) },
      { label: t("menu.delete"), icon: "trash", hook: "data-delete", isDanger: true, isOff: !canRemove, run: run(options.remove) });
  }
  sheet.show({ title: questionName(app, options.question, n), items });
}

/**
 * Opens the list of a round.
 * @param app - the mounted creator
 * @param options - the round, its place and its moves
 */
export function openRoundMenu(app: App, options: RoundMenuOptions): void {
  const { t } = app;
  const { index, quiz, round, preview, playFrom } = options;
  const previewItem: SheetItem = { label: t("menu.previewRound"), icon: "eye", hook: "data-preview", isOff: preview === null, run: run(() => { preview?.(); }) };
  // The tiebreak is only previewed: it is never played from, and it stays last.
  if (isApart(round, app.env.registries.rounds)) {
    const remove: SheetItem[] = options.isCompact ? [{ label: t("tiebreak.remove"), icon: "trash", hook: "data-delete", isDanger: true, run: run(options.remove) }] : [];
    openSheet({ host: app.host, title: t("tiebreak.section"), items: [previewItem, ...remove], closeLabel: t("menu.close"), ...beside(options) });
    return;
  }
  // The last played round is the bottom: the tiebreak stays after it.
  const last = quiz.rounds.filter((one) => !isApart(one, app.env.registries.rounds)).length - 1;
  const edits: SheetItem[] = options.isCompact ? [
    { label: t("menu.duplicate"), icon: "copy", hook: "data-duplicate", run: run(options.duplicate) },
    { label: t("menu.delete"), icon: "trash", hook: "data-delete", isDanger: true, run: run(options.remove) },
  ] : [];
  const items: SheetItem[] = [
    previewItem,
    { label: t("menu.playRound"), icon: "play", hook: "data-play-from", isOff: playFrom === null, run: run(() => { playFrom?.(); }) },
    ...(options.isCompact ? steps(app, index, last, options.move) : []),
    ...ends(app, index, last, options.move),
    ...edits,
  ];
  openSheet({ host: app.host, title: t("round.title", { n: index + 1, name: shownRoundName(app, quiz, round) }), items, closeLabel: t("menu.close"), ...beside(options) });
}
