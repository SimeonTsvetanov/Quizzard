// What the team does on /join (SPEC O2, B7): type the PIN and ask the room, join with a name and a hero, change them in
// the lobby, join again as a new team after a removal, reload a page too old for its room. Each action puts its input
// through the phone's model (run.ts `step`) or opens the socket; a name is checked as the room keeps it (`cleanName`).
import { answerFault, cleanName, phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { PIN_DIGITS, reloadAddress } from "./address.ts";
import { type Run, lookAgain, newTeam, openRoom, render, step } from "./run.ts";
import type { PhoneActions } from "./views/context.ts";
import { heroToPick, takenByOthers } from "./views/heroes.ts";

/** The draft's name and hero as the room gets them, or `null` (and the form says why) when there is no name. */
function teamOf(run: Run, own: string | null): { readonly name: string; readonly hero: string } | null {
  const name = cleanName(run.draft.name);
  const hero = heroToPick(run.draft.hero, takenByOthers(run.page.model.lobby?.taken ?? [], own));
  if (name === null || hero === null) {
    run.page = { ...run.page, teamError: "name" };
    render(run);
    return null;
  }
  run.page = { ...run.page, teamError: null };
  return { name, hero };
}

/** "Join the game": now on a live socket; after a full room, on a new socket once the room's lobby is there. */
function join(run: Run): void {
  const team = teamOf(run, null);
  if (team === null) return;
  if (run.page.model.link === "gone") {
    run.pendingJoin = team;
    newTeam(run);
    render(run);
    return;
  }
  step(run, { type: "join", ...team });
}

/** "Join" on the PIN screen: six digits, then the room is asked (`look`); fewer digits say so under the field. */
function enterPin(run: Run): void {
  const pin = run.draft.pin;
  if (pin.length !== PIN_DIGITS) {
    run.page = { ...run.page, pinError: "short" };
    render(run);
    return;
  }
  run.options.location.showPin(pin);
  run.page = { ...run.page, room: pin, model: phoneStart(), pinError: null, teamError: null, away: false, hadSeat: false };
  openRoom(run);
  render(run);
}

/** The PIN field changed: its error goes, and a room asked for with another PIN is let go. */
function typedPin(run: Run): void {
  const { page } = run;
  const asked = page.room !== null && page.room !== run.draft.pin;
  if (page.pinError === null && !asked && page.model.bye === null) return;
  if (asked || page.model.bye !== null) {
    run.transport?.close();
    run.transport = null;
    run.page = { ...page, room: null, model: phoneStart(), away: false };
  }
  run.page = { ...run.page, pinError: null };
  render(run);
}

/**
 * Returns what the team can do on the page.
 * @param run - the page
 */
export function phoneActions(run: Run): PhoneActions {
  return {
    typedPin: () => { typedPin(run); },
    enterPin: () => { enterPin(run); },
    join: () => { join(run); },
    edit: () => {
      const picture = run.page.model.picture;
      if (picture === null) return;
      run.draft.name = picture.name;
      run.draft.hero = picture.hero;
      run.page = { ...run.page, editing: true, teamError: null };
      lookAgain(run);
      render(run);
    },
    save: () => {
      const team = teamOf(run, run.page.model.picture?.hero ?? null);
      if (team === null) return;
      run.page = { ...run.page, editing: false };
      step(run, { type: "edit", ...team });
    },
    cancel: () => {
      run.page = { ...run.page, editing: false, teamError: null };
      render(run);
    },
    again: () => {
      run.draft.hero = null;
      newTeam(run);
      render(run);
    },
    reload: () => {
      const room = run.page.room ?? run.draft.pin;
      run.options.location.replace(reloadAddress(run.options.location.pathname, run.page.model.speak, room));
    },
    answer: (question, given) => {
      // The room's own rule, asked first (ARCHITECTURE §4): an answer it would refuse is never sent.
      const fault = given === null ? null : answerFault(question, given);
      if (fault !== null) return fault;
      if (run.draft.typed?.q === question.id) run.draft.typed = null;
      step(run, { type: "answer", q: question.id, given });
      return null;
    },
  };
}
