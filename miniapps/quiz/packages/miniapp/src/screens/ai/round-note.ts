// The note after "Add a round with AI" (DECISIONS 2026-12-13): the round and its "+N tiebreak questions", then what
// else is true of the run — fewer tiebreak questions than asked, none (with the way to get them that is on show), the
// questions of a standard round kept or missing, rounds left out. Nothing about the tiebreak when it was full.
import "./texts.ts";
import { MAX_QUESTIONS_PER_ROUND, TIEBREAK_AI_ROUND } from "@simeonts/quizzard-quiz-core";
import type { Translate } from "../../i18n/translate.ts";

/** What a run brought, for its note. */
export interface RoundNoteFacts {
  /** The round's name. */
  readonly name: string;
  /**
   * The tiebreak questions: asked for (0 = the tiebreak was full), in the answer, added, and how many the quiz still
   * lacks to have 5 it can play (above 0, the quiz shows "Write tiebreak questions with AI").
   */
  readonly tiebreak: { readonly asked: number; readonly came: number; readonly added: number; readonly missing: number };
  /** A standard round's questions: asked for, in the answer, kept. */
  readonly questions?: { readonly asked: number; readonly found: number; readonly kept: number };
  /** Rounds of the answer left out. */
  readonly leftOut: number;
}

/** How the tiebreak questions went: the "+N" beside the round's name, or a sentence after it. */
function tiebreakWords(t: Translate, tiebreak: RoundNoteFacts["tiebreak"]): { readonly plus: string; readonly sentence: string } {
  const { asked, came, added } = tiebreak;
  const full = { plus: t("ai.tiebreakFull", { count: added, max: MAX_QUESTIONS_PER_ROUND }), sentence: "" };
  if (asked === 0) return { plus: "", sentence: "" };
  if (added < came) return full;
  if (came === 0) return { plus: "", sentence: t(tiebreak.missing > 0 ? "ai.tiebreakMissing" : "ai.tiebreakMissingSection") };
  if (added < asked) return { plus: t("ai.tiebreakFewer", { count: added, asked }), sentence: "" };
  return asked < TIEBREAK_AI_ROUND ? full : { plus: t("ai.tiebreakPlus", { count: added }), sentence: "" };
}

/** What became of a standard round's questions: some cut, some missing, or nothing to say. */
function questionsWords(t: Translate, questions: RoundNoteFacts["questions"]): string {
  if (!questions) return "";
  if (questions.kept < questions.found) return t("ai.roundQuestionsCut", { kept: questions.kept, found: questions.found });
  return questions.found < questions.asked ? t("ai.roundQuestionsFewer", { found: questions.found, asked: questions.asked }) : "";
}

/**
 * The note after a run: "“Rivers” added · +3 tiebreak questions." and what else to know.
 * @param t - the creator's words
 * @param facts - what the run brought
 */
export function roundNote(t: Translate, facts: RoundNoteFacts): string {
  const { plus, sentence } = tiebreakWords(t, facts.tiebreak);
  const head = [t("ai.roundAdded", { name: facts.name }), ...(plus === "" ? [] : [plus])].join(" · ");
  const leftOut = facts.leftOut > 0 ? t("ai.roundsLeftOut", { count: facts.leftOut + 1 }) : "";
  return [`${head}.`, sentence, questionsWords(t, facts.questions), leftOut].filter((part) => part !== "").join(" ");
}
