// What the team does on /join (SPEC O2, B7): type the PIN and ask the room, join with a name and a hero, change them in
// the lobby, join again as a new team after a removal, join another game, reload a page too old for its room. Each
// action puts its input through the phone's model (run.ts `step`) or opens the socket; a name is checked as the room
// keeps it (`cleanName`).
import { answerFault, cleanName, phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { PIN_DIGITS, reloadAddress } from "./address.ts";
import { type Run, clocksOf, lookAgain, newTeam, openRoom, render, step } from "./run.ts";
import { forgetKeptSeat } from "./storage.ts";
import { liveQuestion } from "./viewing.ts";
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

/**
 * "Join the game": now on a live socket; after a full room, on a new socket once the room's lobby is there; while the
 * connection is down, once it is back (the screen says it is down).
 */
function join(run: Run): void {
  const team = teamOf(run, null);
  if (team === null) return;
  if (run.page.model.link === "gone") {
    run.pendingJoin = team;
    newTeam(run);
    render(run);
    return;
  }
  if (run.page.away) {
    run.pendingJoin = team;
    render(run);
    return;
  }
  step(run, { type: "join", ...team });
}

/**
 * "Join another game": the kept seat is forgotten, the socket closed and the PIN screen shown, its field and the
 * address's PIN empty. From the lobby the team leaves the room first, so its seat and hero are free again; a game over or
 * a room gone is left as it is.
 */
function another(run: Run): void {
  if (run.page.model.picture?.show.at === "lobby") step(run, { type: "leave" });
  forgetKeptSeat();
  run.transport?.close();
  run.transport = null;
  run.pendingJoin = null;
  run.roomVersion = null;
  Object.assign(run.draft, { pin: "", hero: null, typed: null });
  run.page = { model: phoneStart(), room: null, away: false, hadSeat: false, pinError: null, teamError: null, editing: false, viewed: null };
  run.options.location.showPin("");
  render(run);
}

/** "Reload" of a page too old for its room: the room's version, and an address of its own each time it is pressed. */
function reload(run: Run): void {
  const room = run.page.room ?? run.draft.pin;
  run.reloads += 1;
  const fresh = `${clocksOf(run).wall.toString(36)}${String(run.reloads)}`;
  run.options.location.replace(reloadAddress(run.options.location.pathname, run.roomVersion ?? run.page.model.speak, room, fresh));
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

/** Goes to a question of the round's strip, or back to the one on the big screen (`null`, or that question itself). */
function open(run: Run, q: string | null): void {
  const live = liveQuestion(run.page.model);
  const from = run.page.viewed?.from ?? live;
  run.page = { ...run.page, viewed: q === null || q === live || from === null ? null : { q, from } };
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
    another: () => { another(run); },
    reload: () => { reload(run); },
    open: (q) => { open(run, q); },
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
