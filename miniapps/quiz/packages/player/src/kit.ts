/**
 * `@simeonts/quizzard-quiz-player/kit` — what a package that extends the host's player (the online host, online
 * ARCHITECTURE §2–§3) reuses: the solo game's moves it runs per team, the player's DOM helpers and parts, and the
 * types of the seam. Only a lazily loaded extension imports it; the exported page's entry (standalone.ts) never does.
 */
export { withLocks, withSoloPoints, soloMark, scoreIndex } from "./game/solo-step.ts";
export { answersOf, cleanGiven, soloQuiz, withSolo, type PlacedQuestion, type SoloQuiz } from "./game/solo.ts";
export { screenKinds, type ScreenKind } from "./game/kinds.ts";
// Where the next step would lead, so the online host knows when it leaves the round (EARLIER-ANSWERS E3).
export { peekNext } from "./game/step.ts";
// The core's round points, so the online host reads one question's share of a round the way a game alone counts it; and
// one question's marks, so it tells each phone "right", "wrong" or "wait" the way a game alone judges it.
export { questionMarks, scoreEntryOf, soloRoundPoints } from "@simeonts/quizzard-quiz-core/play";
// The rounds counted in "Round 2/5", so the online host's marking names its round as the stage's kicker does.
export { playedRounds } from "@simeonts/quizzard-quiz-core/play";
// The core's judgement of one answer and of a list's answers, so the host's marking view proposes exactly what a game
// alone proposes (a perfect match) and leaves the machine's marks (tapped answers, an empty one) fixed.
export { judge, judgeItems, type Given, type Judgement, type Question } from "@simeonts/quizzard-quiz-core/play";
export { askedOn, takesAnswer, unmarkedHere } from "./game/solo-screen.ts";
export { isSolo, type GameAction, type GameScreen, type GameState, type Solo, type Team } from "./game/state.ts";
export { leaders, roundIds, standings, type Standing } from "./game/scores.ts";
export { finalStandingsOf } from "./game/shootout.ts";
// Through the render entry, as the creator imports it: an extension's lazy chunk that reached only part of it would cut
// the creator's first-open chunks in two (online ARCHITECTURE §2 "Cost").
export { h, icon, type StageIcon } from "./render/index.ts";
export { releaseAfterPointer } from "./render/h.ts";
export { openDialog, type DialogOptions, type Overlay } from "./ui/dialog.ts";
export { pillButton, roundButton } from "./views/parts.ts";
export { barButton } from "./ui/bar.ts";
export { confirmDialog, type ConfirmOptions } from "./ui/confirm.ts";
export { heroHead } from "./views/heroes.ts";
export type { DrawnView, PlayEnv, ViewContext, ViewEntry } from "./views/context.ts";
export type { ChangeListener, ExtensionFace, ExtensionHost, PlayerExtension, SavedPart, Step } from "./extension.ts";
