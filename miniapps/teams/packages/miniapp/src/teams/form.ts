// Form helpers of the team screen: names count, Clear link, the notes under the box and the stepper, teams
// stepper and the error line. Used by mount.ts, names-input.ts, results.ts and result-actions.ts.
import { MAX_TEAMS, MIN_TEAMS, repeatedNames, splitNames } from "@simeonts/teamsync-random-team-generator-core";
import { emitTeamsEvent } from "../host-api.ts";
import type { TeamsScreen } from "./screen.ts";
import { clampTeams, teamsFromQuery } from "./state.ts";

/** Most repeated names a note lists; more end in "…" (a pasted list of a thousand must not fill the screen). */
const MAX_LISTED_REPEATS = 3;

/**
 * Returns how many names the text holds — also while a limit is broken, so the count stays on screen next to the
 * error that names the problem (audit 2026-12-11 F-17).
 */
export function countNames(text: string): number {
  return splitNames(text).length;
}

/** Shows `text` in a note, or hides it (and empties it, so a description that points at it says nothing). */
function showNote(note: HTMLElement, text: string | null): void {
  note.hidden = text === null;
  note.textContent = text ?? "";
}

/**
 * Points out what Generate would refuse or what may surprise, while it is typed (F-17): names written more than once
 * (still allowed — two people can share a name) and more teams than names. Neither blocks anything.
 */
export function renderNotes(screen: TeamsScreen): void {
  const names = splitNames(screen.el.area.value);
  const repeated = repeatedNames(names);
  const listed = repeated.slice(0, MAX_LISTED_REPEATS).join(", ") + (repeated.length > MAX_LISTED_REPEATS ? ", …" : "");
  showNote(screen.el.namesNote, repeated.length > 0 ? screen.t("namesRepeated", { names: listed }) : null);
  const isShort = names.length > 0 && names.length < screen.teams;
  showNote(screen.el.teamsNote, isShort ? screen.t("teamsNeedNames", { teams: screen.teams }) : null);
}

/** Shows the error line under the form (null hides it) and marks the names box invalid. */
export function showError(screen: TeamsScreen, message: string | null): void {
  const { error, area } = screen.el;
  error.hidden = message === null;
  error.textContent = message ?? "";
  area.setAttribute("aria-invalid", String(message !== null));
}

/** Updates the "N names" count and shows Clear only while the box has text. */
export function renderCount(screen: TeamsScreen): void {
  const { area, count, clear } = screen.el;
  const names = countNames(area.value);
  count.textContent = names ? screen.t("namesCount", { count: names }) : "";
  clear.hidden = !area.value.trim();
  renderNotes(screen);
}

/**
 * Shows the number of teams and marks − / + unavailable at the ends of the range with
 * `aria-disabled` — still focusable, so keyboard focus never drops to <body> (accessibility §3).
 */
export function renderStepper(screen: TeamsScreen): void {
  const { teamsValue, decrease, increase } = screen.el;
  teamsValue.textContent = String(screen.teams);
  decrease.setAttribute("aria-disabled", String(screen.teams <= MIN_TEAMS));
  increase.setAttribute("aria-disabled", String(screen.teams >= MAX_TEAMS));
}

/**
 * Sets the number of teams (clamped) and remembers it; the host hears `teams:count` (the standalone
 * site keeps `?teams=` in the address bar with it).
 */
export function setTeams(screen: TeamsScreen, teams: number): void {
  screen.teams = clampTeams(teams);
  screen.saved.setTeams(screen.teams);
  holdWhileOffLink(screen);
  emitTeamsEvent(screen.host, "teams:count", { teams: screen.teams });
  renderStepper(screen);
  renderNotes(screen);
  showError(screen, null);
}

/**
 * A link's `?teams=N` sets the count again at every load of its address, so while the stepper shows another count a
 * reload would undo the change: the host's automatic updates wait meanwhile (Quizmage DECISIONS 2026-12-15 — a tool left
 * alone takes a new version by a reload). Back on the link's count, or the screen left, they may go in again.
 */
function holdWhileOffLink(screen: TeamsScreen): void {
  const fromLink = teamsFromQuery(screen.context.query);
  const isOffLink = fromLink !== null && fromLink !== screen.teams;
  if (isOffLink && screen.linkHold === null) screen.linkHold = screen.context.shell.holdUpdates?.() ?? null;
  if (isOffLink || screen.linkHold === null) return;
  screen.linkHold();
  screen.linkHold = null;
}

/** Replaces the names list, remembers it on this device and updates the count. */
export function setNames(screen: TeamsScreen, text: string): void {
  screen.el.area.value = text;
  screen.saved.setNames(text);
  renderCount(screen);
}
