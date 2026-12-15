// The teams' answers to one question, grouped for marking (docs/online/ARCHITECTURE.md §6 step 8, SPEC B6; screens
// H5a–H5c): teams that gave the same answer stand in one row and are marked with one tap. "The same" is the quiz core's
// one rule (`folded`: case, spaces, Unicode form), as when playing alone. Used by the host's marking view; no DOM.
import { type Given, folded } from "@simeonts/quizzard-quiz-core/play";
import type { PhoneQuestion } from "./protocol.ts";

/** One team's answer to the question, as the host has it after the lock; `null` = the team gave none. */
export interface TeamAnswer {
  readonly team: string;
  readonly given: Given | null;
}

/** A team in the row of one answer of a list, and the place (from 0) it wrote that answer in. */
export interface ItemMember {
  readonly team: string;
  readonly slot: number;
}

/**
 * A row of the marking view: teams that gave the same answer (`given`, the first team's as it gave it), teams that
 * wrote the same answer of a list (`item`, the first team's text, trimmed), or the teams that gave nothing (`none`).
 */
export type AnswerGroup =
  | { readonly kind: "given"; readonly given: Given; readonly teams: readonly string[] }
  | { readonly kind: "item"; readonly text: string; readonly members: readonly ItemMember[] }
  | { readonly kind: "none"; readonly teams: readonly string[] };

type Answered = Exclude<AnswerGroup, { kind: "none" }>;
const sizeOf = (group: Answered): number => (group.kind === "given" ? group.teams.length : group.members.length);

/** What makes two answers of the same type the same, or `null` for an answer that says nothing. */
function keyOf(given: Given): string | null {
  switch (given.type) {
    case "choice":
      return given.picked.length === 0 ? null : JSON.stringify([...new Set(given.picked)].sort());
    case "trueFalse":
      return String(given.value);
    case "digit":
      return String(given.digit);
    case "open":
    case "number": {
      const text = folded(given.text);
      return text === "" ? null : text;
    }
    case "list":
      // Not reached: a list's answers are grouped one by one (itemGroups).
      return null;
  }
}

/** The groups of answers given alone, in the order first seen, and the teams that gave none. */
function givenGroups(question: Pick<PhoneQuestion, "type">, answers: readonly TeamAnswer[]): { groups: Answered[]; none: string[] } {
  const byKey = new Map<string, { given: Given; teams: string[] }>();
  const none: string[] = [];
  for (const { team, given } of answers) {
    // An answer of another type counts as none, as the core's judge reads it.
    const key = given?.type === question.type ? keyOf(given) : null;
    const group = key === null ? undefined : byKey.get(key);
    if (given === null || key === null) none.push(team);
    else if (group) group.teams.push(team);
    else byKey.set(key, { given, teams: [team] });
  }
  return { groups: [...byKey.values()].map(({ given, teams }) => ({ kind: "given", given, teams })), none };
}

/** The groups of a list's answers (a Golden pyramid), one per different text, and the teams that wrote none. */
function itemGroups(question: Pick<PhoneQuestion, "asks">, answers: readonly TeamAnswer[]): { groups: Answered[]; none: string[] } {
  const byKey = new Map<string, { text: string; members: ItemMember[] }>();
  const none: string[] = [];
  for (const { team, given } of answers) {
    const items = given?.type === "list" ? given.items.slice(0, question.asks ?? 0) : [];
    // A text typed again by the same team counts once (the core's judgeItems marks the repeat wrong).
    const own = new Set<string>();
    items.forEach((text, slot) => {
      const key = folded(text);
      if (key === "" || own.has(key)) return;
      own.add(key);
      const group = byKey.get(key);
      if (group) group.members.push({ team, slot });
      else byKey.set(key, { text: text.trim(), members: [{ team, slot }] });
    });
    if (own.size === 0) none.push(team);
  }
  return { groups: [...byKey.values()].map(({ text, members }) => ({ kind: "item", text, members })), none };
}

/**
 * Groups the teams' answers to one question for marking: teams whose answers are the same by the quiz core's rule
 * (`folded`: Unicode NFC, case, spaces) share a group; a list's answers (the Golden pyramid) are grouped one by one, each
 * team in a group with the place it wrote the answer in. Groups come with the most teams first, then in the order first
 * seen; the teams that gave nothing — no answer, an empty text, no option, nothing in a list, or an answer of another
 * type — are one group of their own, last. Plain data: the marking view is drawn from it.
 * @param question - the question as the phones got it: its type and, for a list, how many answers it asks for
 * @param answers - each team's answer, in the teams' order (which decides "first seen")
 * @returns no group for no teams
 */
export function groupAnswers(question: Pick<PhoneQuestion, "type" | "asks">, answers: readonly TeamAnswer[]): readonly AnswerGroup[] {
  const { groups, none } = question.type === "list" ? itemGroups(question, answers) : givenGroups(question, answers);
  // Array.prototype.sort is stable, so groups of the same size keep the order first seen.
  const ordered: AnswerGroup[] = [...groups].sort((a, b) => sizeOf(b) - sizeOf(a));
  if (none.length > 0) ordered.push({ kind: "none", teams: none });
  return ordered;
}
