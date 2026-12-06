/**
 * The draft: the small format an AI assistant writes a quiz in, its guide, and the reading that turns
 * one into a quiz or says what to fix. A door of its own (`@simeonts/quizzard-quiz-core/draft`): the
 * creator loads it only when a person makes a quiz with their assistant.
 */
export * from "./answer-kind.ts";
export * from "./check.ts";
export * from "./check-prompt.ts";
export * from "./convert.ts";
export * from "./guide.ts";
export { type PictureAsk, picturesNeeded } from "./guide-pictures.ts";
export { CONTINUE_RULE, HAND_OVER_HEADING, QUOTES_RULE, isPromptText, jsonBlock } from "./hand-over.ts";
export * from "./issue.ts";
export * from "./pictures.ts";
export * from "./read-text.ts";
export { type TiebreakResult, tiebreakFromDraft } from "./tiebreak.ts";
export * from "./tiebreak-prompt.ts";
