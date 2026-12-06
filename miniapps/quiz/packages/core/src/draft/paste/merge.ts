// The values found in a paste, put together as one draft: the LAST whole quiz, and the rounds (and tiebreak)
// written after it — the next messages of a long quiz, the instructions' own split.
import { type Raw, isRaw } from "../reader.ts";

/** Whether a value is a round on its own: an object with questions or a type, and no rounds. */
function isRound(value: unknown): value is Raw {
  return isRaw(value) && !Array.isArray(value["rounds"]) && (Array.isArray(value["questions"]) || typeof value["type"] === "string");
}

/** Whether an object with rounds is the next part of a quiz, not a quiz of its own: it has no name and no language. */
function isContinuation(value: unknown): value is Raw {
  return isRaw(value) && Array.isArray(value["rounds"]) && value["name"] === undefined && value["title"] === undefined && value["language"] === undefined;
}

/** Whether a later part carries the quiz's tiebreak questions: a bare `{ "tiebreak" }`, or `{ "rounds", "tiebreak" }` with no name. */
function isTiebreakPart(value: unknown): value is Raw {
  return isRaw(value) && Array.isArray(value["tiebreak"]) && value["name"] === undefined && value["title"] === undefined && value["language"] === undefined;
}

/** Whether a value is a whole quiz: rounds, and a name or a language. */
const isQuiz = (value: unknown): value is Raw => isRaw(value) && Array.isArray(value["rounds"]) && !isContinuation(value);

/**
 * Whether a value is a whole answer on its own — a quiz, or the check of the answers — that takes the place
 * of a cut or broken one above it.
 * @param value - a value found in the paste
 */
export const isWhole = (value: unknown): boolean => isQuiz(value) || (isRaw(value) && Array.isArray(value["check"]));

/** The rounds a value carries when it is not a whole quiz: a round, a list of them, or `{ "rounds" }` with no name. */
function looseRounds(value: unknown): readonly Raw[] {
  if (isRound(value)) return [value];
  if (isContinuation(value)) return (value["rounds"] as readonly unknown[]).filter(isRaw);
  return Array.isArray(value) && value.length > 0 && value.every(isRound) ? value : [];
}

/**
 * Rounds with no quiz around them. A one-round quiz written flat — one bare object `{ "name", "language",
 * "questions" }`, not in a list — is a quiz: its name, language and teams are the quiz's. A round in a list
 * is always a round (what "Write rounds with AI" asks for), and keeps its name.
 */
function liftQuiz(found: readonly unknown[], rounds: readonly Raw[]): Raw {
  const [only] = rounds;
  const isBare = found.length === 1 && found[0] === only;
  if (rounds.length !== 1 || !only || !isBare || (only["language"] === undefined && only["teams"] === undefined)) return { rounds };
  const { name, title, language, teams, ...round } = only;
  return { name: name ?? title, language, teams, rounds: [round] };
}

/** The draft with the last tiebreak list written after its quiz, when the quiz has none of its own. */
function withTiebreak(draft: Raw, later: readonly unknown[]): Raw {
  const tiebreak = draft["tiebreak"] === undefined ? later.findLast(isTiebreakPart)?.["tiebreak"] : undefined;
  return tiebreak === undefined ? draft : { ...draft, tiebreak };
}

/**
 * The parts as one draft: the last whole quiz gives the name, the settings and its rounds; the rounds
 * written after it (the next messages of a long quiz) follow, and — when the quiz has none — the last
 * tiebreak list written after it (with no quiz and no rounds, `{ rounds: [], tiebreak }`). An earlier quiz — the
 * instructions' example, a version that was refused — is left out, with the loose rounds that belonged to it.
 * @param found - every value found in the paste, in order
 */
export function merge(found: readonly unknown[]): Raw | undefined {
  const last = found.findLastIndex(isQuiz);
  const head = last >= 0 ? (found[last] as Raw) : undefined;
  const later = found.slice(last + 1);
  const after = later.flatMap(looseRounds);
  // Tiebreak questions alone ("Write tiebreak questions with AI" written as `{ "tiebreak": [...] }`) are an answer too.
  if (!head) return after.length > 0 || later.some(isTiebreakPart) ? withTiebreak(liftQuiz(found, after), later) : undefined;
  return withTiebreak({ ...head, rounds: [...(head["rounds"] as readonly unknown[]), ...after] }, later);
}
