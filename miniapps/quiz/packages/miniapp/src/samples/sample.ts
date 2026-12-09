// What a sample quiz is, and how it becomes a quiz: its draft read by core's `fromDraft`, the same reading an
// AI assistant's answer gets — so a sample is held to every rule a quiz is. Pure; screens/samples.ts uses it.
import type { Env, Quiz } from "@simeonts/quizzard-quiz-core";
import { fromDraft } from "@simeonts/quizzard-quiz-core/draft";
import type { Lang } from "../contract.ts";

/** A ready-made quiz the library offers to play or copy. */
export interface Sample {
  /** Stable and unique: the id of the quiz it is played as (its game is kept under it), and the route's. */
  readonly id: string;
  /** The language it is written in. */
  readonly language: Lang;
  /** The quiz in the draft format (core draft/: what an AI answer or the guide's example looks like). */
  readonly draft: Readonly<Record<string, unknown>>;
}

/** Inputs of {@link sampleQuiz}. */
export interface SampleOptions {
  /** The quiz's two dates (ISO 8601). */
  readonly now: string;
  /** Ids and registries: a copy takes random ids, a played sample counting ones (a reload continues its game). */
  readonly env: Env;
  /** The tiebreak's name in the sample's language. */
  readonly tiebreakName: string;
  /** Whether the quiz keeps the sample's id (it is played) or the id the reading gave it (a copy). */
  readonly keepsId: boolean;
}

/**
 * The quiz of a sample; `undefined` if its draft broke a rule (the unit tests make sure none does).
 * @param sample - the sample
 * @param options - the time, the ids and the tiebreak's name
 */
export function sampleQuiz(sample: Sample, options: SampleOptions): Quiz | undefined {
  const name = typeof sample.draft["name"] === "string" ? sample.draft["name"] : sample.id;
  const draftOptions = { now: options.now, language: sample.language, quizName: name, tiebreakName: options.tiebreakName, roundName: (n: number) => String(n) };
  const { quiz } = fromDraft(sample.draft, draftOptions, options.env);
  if (!quiz) return undefined;
  return options.keepsId ? { ...quiz, id: sample.id } : quiz;
}

/**
 * The languages whose samples are offered in every app language. The others' are offered only in their own: the
 * German ones are written for a German table (a Kneipenquiz), not for everyone (languages PLAN G-02).
 */
export const SAMPLES_FOR_EVERYONE: readonly Lang[] = ["en", "bg"];

/**
 * The samples offered in a language: its own first, then those every language offers, each language's in its own order.
 * @param samples - all of them
 * @param lang - the language the app shows
 */
export function samplesFor<T extends Pick<Sample, "language">>(samples: readonly T[], lang: Lang): T[] {
  const others = samples.filter((one) => one.language !== lang && SAMPLES_FOR_EVERYONE.includes(one.language));
  return [...samples.filter((one) => one.language === lang), ...others];
}
