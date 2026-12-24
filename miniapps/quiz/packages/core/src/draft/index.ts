/**
 * The draft: the small format an AI assistant writes a quiz in, its guide, and the reading that turns
 * one into a quiz or says what to fix. A door of its own (`@simeonts/quizzard-quiz-core/draft`): the
 * creator loads it only when a person makes a quiz with their assistant.
 */
export * from "./answer-kind.ts";
export { AVOID_ANSWER_MAX, AVOID_LINE_MAX, PROMPT_BUDGET, answersToAvoid } from "./avoid.ts";
export * from "./check.ts";
export * from "./check-prompt.ts";
export { namesClips, plainClips } from "./clip-fields.ts";
export { FREE_PLAYS, type PendingClip } from "./clips.ts";
export * from "./convert.ts";
export * from "./guide.ts";
export * from "./guide-round.ts";
export { type PictureAsk, picturesNeeded } from "./guide-pictures.ts";
export { CONTINUE_RULE, HAND_OVER_HEADING, QUOTES_RULE, isPromptText, jsonBlock } from "./hand-over.ts";
export * from "./issue.ts";
export * from "./one-round.ts";
// The quiz languages travel with the draft: every prompt and form names them (the list is also in the main entry).
export * from "../languages.ts";
export * from "./language-names.ts";
export * from "./pictures.ts";
export * from "./read-text.ts";
export * from "./round-choice.ts";
export { type TiebreakResult, tiebreakFromDraft } from "./tiebreak.ts";
export * from "./tiebreak-top-up.ts";
export * from "./tiebreak-prompt.ts";
export { ANGLES, type Random, SEARCHES_MAX, SEARCHES_MIN, type Variety, cryptoRandom, drawAngles, drawSearches, drawVariety } from "./variety.ts";
