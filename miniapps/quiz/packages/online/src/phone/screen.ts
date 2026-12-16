// Which screen the phone page shows (SPEC O2, O7, O8, B5, B7; the mock-ups P1–P8b of docs/online/screens): a pure
// function of the phone's model (online-core `phoneModel`, which owns every rule of the room) and of what only the page
// knows — the PIN typed, whether the socket is away, a team form's error. join.ts keeps that state; views/ draw it.
import { type PhoneModel, type PhoneQuestion, questionsOn } from "@simeonts/quizzard-quiz-online-core";
import { type FinalView, type RevealedView, finalOf, revealedOf } from "./states.ts";

/** Why the PIN screen says something under the field. */
export type PinError = "short" | "wrong" | "offline";
/** Why the team screen says something under the picker (`offline`: the room is out of reach, the join waits for it). */
export type TeamError = "name" | "taken" | "full" | "offline";

/** What only the page knows, beside the phone's model. */
export interface PageState {
  readonly model: PhoneModel;
  /** The room this page talks to (its PIN), or `null` while the PIN is typed. */
  readonly room: string | null;
  /** The socket is lost and being tried again. */
  readonly away: boolean;
  /** The phone held a seat when the room said `bye`: "no such room" then means the room is gone, not a wrong PIN. */
  readonly hadSeat: boolean;
  readonly pinError: PinError | null;
  readonly teamError: TeamError | null;
  /** The team changes its name or hero in the lobby. */
  readonly editing: boolean;
}

/** A screen of the phone page. `lost`: the room is out of reach, the screen stays dimmed under the banner (P7). */
export type Screen =
  | { readonly kind: "pin"; readonly error: PinError | null; readonly busy: boolean }
  | { readonly kind: "team"; readonly edit: boolean; readonly late: boolean; readonly error: TeamError | null; readonly busy: boolean }
  | { readonly kind: "connecting" }
  | { readonly kind: "lobby"; readonly lost: boolean }
  | { readonly kind: "wait"; readonly lost: boolean }
  /** `questions`: the show's `q`, then its `more` (a Golden pyramid's four on one screen). */
  | { readonly kind: "question"; readonly questions: readonly PhoneQuestion[]; readonly lost: boolean }
  | { readonly kind: "final"; readonly final: FinalView; readonly lost: boolean }
  | { readonly kind: "revealed"; readonly revealed: RevealedView; readonly lost: boolean }
  | { readonly kind: "end"; readonly lost: boolean }
  | { readonly kind: "removed" }
  | { readonly kind: "gone" }
  | { readonly kind: "replaced" }
  | { readonly kind: "outdated" };

/**
 * Returns the screen for the page's state.
 * @param page - the phone's model and the page's own state
 */
export function screenOf(page: PageState): Screen {
  const { model } = page;
  if (model.bye !== null) return farewellScreen(page, model.bye);
  if (page.room === null) return { kind: "pin", error: page.pinError, busy: false };
  const { picture } = model;
  if (picture === null) {
    if (model.seat !== null) return { kind: "connecting" };
    if (model.lobby === null) return { kind: "pin", error: page.away ? "offline" : page.pinError, busy: true };
    if (page.away) return { kind: "team", edit: false, late: model.lobby.state !== "lobby", error: "offline", busy: true };
    return { kind: "team", edit: false, late: model.lobby.state !== "lobby", error: page.teamError, busy: model.link === "joining" };
  }
  const lost = model.link !== "on";
  const { show } = picture;
  const revealed = revealedOf(model);
  if (revealed !== null) return { kind: "revealed", revealed, lost };
  switch (show.at) {
    case "lobby":
      return page.editing && !lost ? { kind: "team", edit: true, late: false, error: page.teamError, busy: false } : { kind: "lobby", lost };
    case "wait":
      return { kind: "wait", lost };
    case "question": {
      const final = finalOf(model);
      return final === null ? { kind: "question", questions: questionsOn(show), lost } : { kind: "final", final, lost };
    }
    case "end":
      return { kind: "end", lost };
  }
}

/** The screen after the room said `bye`. */
function farewellScreen(page: PageState, why: NonNullable<PhoneModel["bye"]>): Screen {
  switch (why) {
    case "none":
      return page.hadSeat ? { kind: "gone" } : { kind: "pin", error: "wrong", busy: false };
    case "removed":
      return { kind: "removed" };
    case "ended":
    case "expired":
      return { kind: "gone" };
    case "replaced":
      return { kind: "replaced" };
    case "version":
      return { kind: "outdated" };
    case "busy":
      return { kind: "team", edit: false, late: false, error: "full", busy: false };
  }
}

/**
 * Returns what a screen is, apart from what changes in place (errors, busy, the taken heroes, the clock, the banner):
 * the page builds a screen anew only when this changes, so a field keeps its focus and what was typed.
 * @param screen - a screen
 */
export function screenKey(screen: Screen): string {
  switch (screen.kind) {
    case "team":
      return screen.edit ? "team-edit" : "team";
    case "question":
      return `question:${screen.questions.map((question) => question.id).join(",")}`;
    case "final":
      // A late refusal is news of its own (P5b): its screen is built anew and its title read.
      return `final:${screen.final.answers.map((answer) => answer.question.id).join(",")}:${screen.final.answers.some((answer) => answer.late !== null) ? "late" : ""}`;
    case "revealed":
      // A new mark, points, or the result of another question of the screen change it in place (each result is a live
      // region); the screen is built anew only for other questions.
      return `revealed:${screen.revealed.items.map((item) => item.question?.id ?? item.result?.q ?? "").join(",")}`;
    case "pin":
    case "connecting":
    case "lobby":
    case "wait":
    case "end":
    case "removed":
    case "gone":
    case "replaced":
    case "outdated":
      return screen.kind;
  }
}
