// Starts the phone page /join (SPEC O2, O8; online ARCHITECTURE §4 "PIN / token", §6 "A phone reloads", §7): a seat kept
// on this phone comes `back` to its room; else a PIN in the address (a scanned QR code) asks the room at once, so the
// team lands on its name and hero; else the PIN screen. The texts of one language and the heroes' chunk load meanwhile,
// each fetched again when it fails (retry.ts); the page checks its socket whenever it wakes (wake.ts)
// and keeps the phone's screen awake while the team plays (awake.ts).
import { phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { phoneActions } from "./actions.ts";
import { createAwake } from "./awake.ts";
import { begin, followHash } from "./enter.ts";
import { loadHeroStills } from "./hero-art.ts";
import { browserLang } from "./i18n/index.ts";
import { createLateSeen } from "./late-seen.ts";
import { loadWithRetry } from "./retry.ts";
import { type JoinOptions, type Run, lookAgain, render, setLanguage, step } from "./run.ts";
import { screenOf } from "./screen.ts";
import { watchWake } from "./wake.ts";

export type { JoinOptions, PageLocation } from "./run.ts";

/** How often the page asks the room again which heroes are taken while a team picks one, in ms. */
export const LOOK_EVERY_MS = 4_000;

/** A running page. */
export interface JoinPage {
  /** The address's `#` changed under the open page (another room's link was tapped): goes to that room. */
  followHash(hash: string): void;
  /** Stops the socket and the timers (tests; a page simply ends). */
  stop(): void;
}

/**
 * Starts the phone page in its root.
 * @param options - the root, the room server, the address and the browser's parts (each can be handed in by a test)
 */
export function startJoinPage(options: JoinOptions): JoinPage {
  const run: Run = {
    options, draft: { pin: "", name: "", hero: null, typed: null }, actions: null, lateSeen: null, awake: null, transport: null, lang: browserLang(options.languages), texts: null, loading: null, heroes: null, drawn: null, pendingJoin: null, totals: new Map(),
    page: { model: phoneStart(), room: null, away: false, hadSeat: false, pinError: null, teamError: null, editing: false, viewed: null }, sleptMs: 0, roomVersion: null, reloads: 0,
  };
  run.actions = phoneActions(run);
  run.lateSeen = createLateSeen(options.root.ownerDocument, (input) => { step(run, input); });
  run.awake = createAwake(options.root.ownerDocument);
  let isRunning = true;
  setLanguage(run, run.lang);
  // Until the figures come, the picker and the bar show the heroes' names (render.ts fills the slots when they come).
  loadWithRetry(options.loadHeroes ?? loadHeroStills, {
    isWanted: () => isRunning && run.heroes === null,
    onLoad: (heroes) => {
      run.heroes = heroes;
      render(run);
    },
  });
  begin(run);
  const stopWatching = watchWake(run);
  // The picker is live (SPEC O2): while a team picks, the room is asked again which heroes are taken.
  const looking = setInterval(() => {
    if (screenOf(run.page).kind === "team" && (run.page.model.link === "looking" || run.page.model.link === "on")) lookAgain(run);
  }, LOOK_EVERY_MS);
  return {
    followHash: (hash) => { followHash(run, hash); },
    stop: () => {
      isRunning = false;
      run.loading = null;
      stopWatching();
      clearInterval(looking);
      run.lateSeen?.stop();
      run.awake?.stop();
      run.transport?.close();
      run.drawn?.view.dispose?.();
    },
  };
}
