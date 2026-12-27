// What every answer pad of the phone is (online ARCHITECTURE §7 "written anew in phone/pads/"): its parts on the
// question's screen, and one `update` that draws it from the phone's model (states.ts `padViewOf`) — the pad never keeps
// the team's answer itself; what it sends goes through the page's `answer` action, which checks it with `isGivenFor`.
import type { AnswerFault, Given, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import type { PadView } from "../states.ts";
import type { Draft } from "../views/context.ts";
import type { Say } from "../views/frame.ts";

/** What a pad is made with. */
export interface PadContext {
  readonly say: Say;
  readonly question: PhoneQuestion;
  /** The question's words (its `h1`): a pad puts them where its mock-up has them. */
  readonly words: HTMLElement;
  /** The question takes changes until its round ends, not only while its time runs (docs/online/EARLIER-ANSWERS.md). */
  readonly isUntilRound: boolean;
  /** Gives an answer (`null` clears it); the reason when it was not sent. */
  readonly give: (given: Given | null) => AnswerFault | null;
  /** What the team typed and has not sent: kept by the page, so it survives the screen being drawn again. */
  readonly draft: Draft;
  /** Draws the pad again from the model (after the team typed). */
  readonly refresh: () => void;
  /** Whether the room is out of reach now (a window open over the screen says so; what it sends waits for the room). */
  readonly isAway: () => boolean;
}

/** A pad on the question's screen. */
export interface Pad {
  /** Under the question's place and clock: the words and the pad. */
  readonly body: readonly Node[];
  /** In the bar of actions, pinned to the bottom (the pyramid's save line, P4f). */
  readonly actions: readonly Node[];
  /** Windows over the screen (the pyramid's entry window): outside the screen's body, so they stay in reach under P7. */
  readonly layers?: readonly Node[];
  /** Draws the pad from the model: the answer shown, the save line, whether it takes a change. */
  readonly update: (view: PadView) => void;
  /**
   * Sends what is typed and not sent, before the screen goes to another one; returns whether something went out (the
   * page was drawn again meanwhile). A tapped pad holds nothing back.
   */
  readonly flush?: () => boolean;
  /** Lets go of what the pad holds open (the pyramid's window). */
  readonly dispose?: () => void;
}

/** The id of the question's words, for the groups of options that are named by them. */
export const QUESTION_WORDS_ID = "join-q";
