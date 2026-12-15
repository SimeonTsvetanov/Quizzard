// Starts the phone page /join (SPEC O2, O8; online ARCHITECTURE §4 "PIN / token", §6 "A phone reloads", §7): a seat kept
// on this phone comes `back` to its room; else a PIN in the address (a scanned QR code) asks the room at once, so the
// team lands on its name and hero; else the PIN screen. The texts of one language and the heroes' chunk load meanwhile.
import { phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { phoneActions } from "./actions.ts";
import { pinOfHash } from "./address.ts";
import { loadHeroStills } from "./hero-art.ts";
import { browserLang } from "./i18n/index.ts";
import { type JoinOptions, type Run, lookAgain, openRoom, render, setLanguage } from "./run.ts";
import { screenOf } from "./screen.ts";
import { forgetKeptSeat, readKeptSeat } from "./storage.ts";

export type { JoinOptions, PageLocation } from "./run.ts";

/** How often the page asks the room again which heroes are taken while a team picks one, in ms. */
export const LOOK_EVERY_MS = 4_000;

/** A running page. */
export interface JoinPage {
  /** Stops the socket and the timers (tests; a page simply ends). */
  stop(): void;
}

/** Where the page begins: the kept seat's room, the address's PIN, or nothing yet. */
function begin(run: Run): void {
  const kept = readKeptSeat((run.options.wall ?? (() => Date.now()))());
  const hashPin = pinOfHash(run.options.location.hash);
  if (kept !== null && (hashPin === null || hashPin === kept.pin)) {
    run.draft.pin = kept.pin;
    run.page = { ...run.page, room: kept.pin, model: phoneStart(kept), hadSeat: true };
    openRoom(run);
    return;
  }
  // A seat of another room: a QR code of a new game was scanned, that room is the past.
  if (kept !== null) forgetKeptSeat();
  if (hashPin === null) return;
  run.draft.pin = hashPin;
  run.page = { ...run.page, room: hashPin };
  openRoom(run);
}

/**
 * Starts the phone page in its root.
 * @param options - the root, the room server, the address and the browser's parts (each can be handed in by a test)
 */
export function startJoinPage(options: JoinOptions): JoinPage {
  const run: Run = {
    options, draft: { pin: "", name: "", hero: null, typed: null }, actions: null, transport: null, lang: browserLang(options.languages), texts: null, heroes: null, drawn: null, pendingJoin: null, totals: new Map(),
    page: { model: phoneStart(), room: null, away: false, hadSeat: false, pinError: null, teamError: null, editing: false },
  };
  run.actions = phoneActions(run);
  setLanguage(run, run.lang);
  void (options.loadHeroes ?? loadHeroStills)().then((heroes) => {
    run.heroes = heroes;
    render(run);
  }, () => undefined);
  begin(run);
  // The picker is live (SPEC O2): while a team picks, the room is asked again which heroes are taken.
  const looking = setInterval(() => {
    if (screenOf(run.page).kind === "team" && (run.page.model.link === "looking" || run.page.model.link === "on")) lookAgain(run);
  }, LOOK_EVERY_MS);
  return {
    stop: () => {
      clearInterval(looking);
      run.transport?.close();
      run.drawn?.view.dispose?.();
    },
  };
}
