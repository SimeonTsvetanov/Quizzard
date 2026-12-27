// The round's answer sheet of a saved online game read back for saved.ts (docs/online/EARLIER-ANSWERS.md): its key, its
// round and questions fitted to the quiz as it is now, and the numbers of the answers this device holds — hand checks, as
// the stored value may be anything. A game saved without them (0.82 and older) goes on as it was. Pure.
import { MAX_SEATS } from "@simeonts/quizzard-quiz-online-core";
import type { SoloQuiz } from "@simeonts/quizzard-quiz-player/kit";
import type { Online, RoundSheet } from "./model.ts";

/** The parts of the online game that keep a round's sheet. */
type SheetParts = Pick<Online, "earlier" | "sheet" | "sheetless" | "sheetNo">;

const KEY = /^s\d{1,9}$/;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** One question's numbers by seat; an entry that is none is left out. */
function readNumbers(value: unknown): Readonly<Record<number, number>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => /^[1-9]\d*$/.test(entry[0]) && isCount(entry[1])).slice(0, MAX_SEATS));
}

/** The saved sheet; `undefined` when it is none, or its round is not in the quiz any more. */
function readRoundSheet(value: unknown, quiz: SoloQuiz): RoundSheet | undefined {
  if (!isRecord(value)) return undefined;
  const { key, round, asked, have } = value;
  const placed = typeof round === "string" ? quiz.rounds.get(round) : undefined;
  if (typeof key !== "string" || !KEY.test(key) || placed === undefined || !Array.isArray(asked)) return undefined;
  const saved = new Set<unknown>(asked);
  const ids = placed.questions.map((question) => question.id).filter((id) => saved.has(id));
  const numbers = isRecord(have) ? have : {};
  const flags = {
    ...(value["whole"] === true ? { whole: true as const } : {}),
    ...(value["leaving"] === true ? { leaving: true as const } : {}),
    ...(value["shut"] === true ? { shut: true as const } : {}),
  };
  const held = Object.fromEntries(ids.filter((id) => Object.hasOwn(numbers, id)).map((id) => [id, readNumbers(numbers[id])]));
  return { key, round: placed.id, asked: ids, have: held, ...flags };
}

/**
 * Reads the sheet's parts of a saved online game.
 * @param value - the saved online part
 * @param quiz - the quiz as it is now
 */
export function readSheetParts(value: Readonly<Record<string, unknown>>, quiz: SoloQuiz): SheetParts {
  const sheet = readRoundSheet(value["sheet"], quiz);
  const { sheetless, sheetNo } = value;
  return {
    ...(value["earlier"] === true ? { earlier: true as const } : {}),
    ...(sheet === undefined ? {} : { sheet }),
    ...(typeof sheetless === "string" && quiz.rounds.has(sheetless) ? { sheetless } : {}),
    ...(isCount(sheetNo) ? { sheetNo } : {}),
  };
}

/**
 * Returns the sheet's parts as they are stored; none for a game without.
 * @param online - the online part
 */
export function writeSheetParts({ earlier, sheet, sheetless, sheetNo }: Online): SheetParts {
  return { ...(earlier === undefined ? {} : { earlier }), ...(sheet === undefined ? {} : { sheet }), ...(sheetless === undefined ? {} : { sheetless }), ...(sheetNo === undefined ? {} : { sheetNo }) };
}
