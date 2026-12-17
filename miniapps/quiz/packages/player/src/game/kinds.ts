// The pure half of every screen (the views/ registry holds the drawn half under the same ids): what
// the game needs to know to move through it — whether it has a timer, how many reveals, whether it
// is left out right now. The reducer asks this registry and never switches on a screen's name, so a
// later round kind adds its screen here (and its view) and nothing else changes.
import { type Question, type Registry, type RegistryEntry, type Round, PYRAMID_SCREENS, SAFE_SCREENS, SHOOTOUT_SCREENS, STANDARD_SCREENS, TASK_SCREENS, createRegistry, effectiveSeconds, pyramidSeconds } from "@simeonts/quizzard-quiz-core/play";
import { isFirstShared } from "./scores.ts";
import { isShootoutDecided, isShootoutLive, isShootoutQuestionShown } from "./shootout.ts";
import { PLAYER_SCREENS, type GameScreen, type GameState } from "./state.ts";

/** A screen kind's rules. */
export interface ScreenKind extends RegistryEntry {
  /** The timer's length on this screen; no function = no timer. */
  seconds?(round: Round, question: Question): number;
  /** The timer's length on a screen that is a round's, not one question's (the Golden pyramid's four questions at once). */
  roundSeconds?(round: Round): number;
  /** Reveals before the game moves on; none when left out. */
  readonly steps?: number;
  /** The reveals are parts that a wide screen shows at once (see `GameScreen.upright`). */
  readonly upright?: true;
  /** Whether the game passes over the screen as things stand. */
  isSkipped?(state: GameState, screen: GameScreen): boolean;
  /** The screen asks its question: the question's music plays and its clip leads (create.ts). */
  readonly isQuestion?: true;
  /**
   * The screen asks every question of its round at once (the Golden pyramid's): played alone, it takes their answers
   * and leaving it makes them all final (game/solo-screen.ts `askedOn`).
   */
  readonly asksRound?: true;
  /** The screen reveals the answer: the file kept for the answer takes the question's place. */
  readonly isAnswer?: true;
  /** The screen shows no media at all: no picture, clip or music, nothing to zoom. */
  readonly noMedia?: true;
  /** The round's points are entered here: a solo game marks its typed answers here, and holds "next" until they are (game/solo-screen.ts `unmarkedHere`). */
  readonly isScoreEntry?: true;
  /**
   * A screen between two rounds, where the room waits while the host talks, marks or counts: the quiz's songs
   * play on it as in a break (ui/music.ts, Moni 2026-12-17).
   */
  readonly isInterval?: true;
}

/** A fresh registry with the screens of a standard round and the player's own. */
export function createScreenKinds(): Registry<ScreenKind> {
  return createRegistry<ScreenKind>([
    { id: PLAYER_SCREENS.title },
    { id: PLAYER_SCREENS.teams },
    { id: STANDARD_SCREENS.rules },
    { id: STANDARD_SCREENS.question, seconds: effectiveSeconds, isQuestion: true },
    { id: PYRAMID_SCREENS.all, roundSeconds: pyramidSeconds, asksRound: true },
    { id: STANDARD_SCREENS.answers, isInterval: true },
    // One press shows the answer's slide whole (Moni 2026-11-26): the answer comes in by itself a moment after the question (styles/clock.css).
    { id: STANDARD_SCREENS.answer, isAnswer: true },
    // A Safe whose answers are not shown one by one: the whole code on one slide.
    { id: SAFE_SCREENS.code },
    // The round's answers in one list, then the points entry: two parts on an upright screen, one screen on a wide one.
    { id: STANDARD_SCREENS.score, steps: 1, upright: true, isScoreEntry: true, isInterval: true },
    // A round without answers: the points alone, in one part on any screen.
    { id: TASK_SCREENS.tally, isScoreEntry: true, isInterval: true },
    { id: STANDARD_SCREENS.board, isInterval: true },
    // The shootout (TIEBREAK-PLAN §5.2): only while first place is shared and not skipped; a question until one before it decided it.
    { id: SHOOTOUT_SCREENS.intro, isSkipped: (state) => !isShootoutLive(state) },
    { id: SHOOTOUT_SCREENS.question, seconds: effectiveSeconds, isQuestion: true, isSkipped: (state, screen) => !isShootoutQuestionShown(state, screen) },
    // Its answer with each team's mark: the answer and the result come in one reveal; no media (§10.7).
    { id: SHOOTOUT_SCREENS.answer, steps: 1, noMedia: true, isSkipped: (state, screen) => !isShootoutQuestionShown(state, screen) },
    // A pick of the winner does not hide it: the host can go back and change it.
    { id: PLAYER_SCREENS.tie, isSkipped: (state) => !isFirstShared(state) || isShootoutDecided(state) },
    { id: PLAYER_SCREENS.final },
  ]);
}

/** The player's shared screen kinds: the default of every function that needs them. */
export const screenKinds: Registry<ScreenKind> = createScreenKinds();
