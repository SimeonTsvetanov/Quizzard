// "Add round" (SPEC §10): a sheet with one card per round kind — Standard, Golden pyramid, Safe … — each
// with its icon and one sentence. A special round arrives ready-made: its questions, its answer type,
// its points and time, and its rules text in the quiz's language. Loaded with the first press; the "New quiz"
// window lists the same kinds for a new quiz's first round (new-quiz-window.ts).
import { type Quiz, type Round, addRoundOfKind, laughPrizes, playedRounds, safeBonus, taskPoints } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { type SheetItem, openSheet } from "../dom/sheet.ts";
import { quizWords } from "../i18n/translate.ts";
import { type RoundKindUi, roundKindUis } from "../round-kinds-ui.ts";
import { openRound } from "./round-moves.ts";

/** The round `next` has and `quiz` had not: a new round goes before the tiebreak, so it is not always the last. */
function addedRound(quiz: Quiz, next: Quiz): Round | undefined {
  return next.rounds.find((round) => !quiz.rounds.some((old) => old.id === round.id));
}

/**
 * Adds a round of a kind to the open quiz, named and with its rules in the quiz's language.
 * @param app - the mounted creator, a quiz open
 * @param kind - the round's kind
 * @returns the round added, or `undefined` when none was (no quiz open, no room, the creator left meanwhile)
 */
export async function addKindRound(app: App, kind: RoundKindUi): Promise<Round | undefined> {
  const before = app.current?.quiz;
  if (!before) return undefined;
  const { lang, words } = await quizWords(before.language, app.lang);
  const quiz = app.current?.quiz;
  if (!quiz || app.signal.aborted) return undefined;
  // Numbered among the played rounds: the tiebreak is never "Round n".
  const name = kind.fixed === undefined ? app.t("round.defaultName", { n: playedRounds(quiz, app.env.registries.rounds).length + 1 }) : words(kind.label);
  // The bonus a new Safe starts with is its kind's default: the core gives it to the round.
  const draft = addRoundOfKind(quiz, { kind: kind.id, name }, app.env);
  const added = addedRound(quiz, draft);
  if (draft === quiz || !added) return undefined;
  const rules = kind.rules === undefined ? "" : words(kind.rules, { bonus: safeBonus(added), ...laughPrizes(added), points: taskPoints(added), minutes: (added.defaults.seconds / 60).toLocaleString(lang, { maximumFractionDigits: 1 }) });
  const next = rules === "" ? draft : addRoundOfKind(quiz, { kind: kind.id, name, rules }, app.env);
  const round = addedRound(quiz, next);
  return app.change(next) ? round : undefined;
}

/** Adds a round of a kind and opens it. */
async function add(app: App, kind: RoundKindUi): Promise<void> {
  const round = await addKindRound(app, kind);
  if (!round) return;
  const isFree = kind.fixed === undefined;
  // A standard round's name is the next thing to type; a special one opens on its questions.
  app.view.selectNext = isFree;
  openRound(app, round.id, isFree ? "[data-round-name]" : undefined);
}

/**
 * The round kinds a person chooses from, in the chooser's order: a kind apart (the tiebreak) is never chosen here — it
 * has its own section on the quiz screen.
 * @param app - the mounted creator
 */
export function choosableKinds(app: App): RoundKindUi[] {
  return app.env.registries.rounds.list().flatMap((entry) => {
    const face = entry.apart === true ? undefined : roundKindUis.get(entry.id);
    return face ? [face] : [];
  });
}

/**
 * The lines of a list of round kinds: icon, name and one sentence each; the first (the standard round) marked as the
 * usual one when asked.
 * @param app - the mounted creator
 * @param pick - what choosing a kind does
 * @param isUsualMarked - mark the first kind as the usual choice (the "New quiz" window)
 */
export function kindItems(app: App, pick: (kind: RoundKindUi) => void, isUsualMarked = false): SheetItem[] {
  return choosableKinds(app).map((kind, index) => ({
    label: app.t(kind.label),
    detail: app.t(kind.text),
    icon: kind.icon,
    isWrapped: true,
    isUsual: isUsualMarked && index === 0,
    hook: `data-pick-${kind.id}`,
    run: () => {
      pick(kind);
      return undefined;
    },
  }));
}

/**
 * Opens the chooser of a new round's kind.
 * @param app - the mounted creator
 */
export function chooseRoundKind(app: App): void {
  const { t } = app;
  openSheet({
    host: app.host,
    title: t("roundKind.title"),
    text: t("roundKind.text"),
    closeLabel: t("menu.close"),
    items: kindItems(app, (kind) => { void add(app, kind); }),
  });
}
