// A team's name as it joins from a phone (docs/online/ARCHITECTURE.md §4 "Host key, seat token"; SPEC B7): cleaned as
// the player cleans a typed name, and given a number when another team has it already. Used by the room at `join` and
// `edit`, and by the host's rename; a default name ("Team 3") is the host's, in its language.
import { NAME_MAX, cutText } from "./limits.ts";

/**
 * Returns a typed team name as a team keeps it: spaces trimmed, cut to {@link NAME_MAX} characters as the player cuts
 * a name (whole characters as people see them) and to the units `fitsText` allows, trimmed again where the cut left a
 * space — so a cleaned name always passes the frame readers.
 * @param typed - the name as typed on the phone
 * @returns `null` for a name of nothing but spaces: the host gives that team its default name
 */
export function cleanName(typed: string): string | null {
  const name = cutText(typed.trim(), NAME_MAX).trimEnd();
  return name === "" ? null : name;
}

/**
 * Returns a name no other team has: the name itself when it is free, else the name with the lowest free number from 2,
 * written as the player numbers a hero's name used twice ("Lions (2)"); the name is cut first where the number would
 * make it longer than {@link NAME_MAX}. Names are compared exactly, as the player compares them.
 * @param name - a cleaned name ({@link cleanName})
 * @param taken - the other teams' names
 */
export function uniqueName(name: string, taken: readonly string[]): string {
  const names = new Set(taken);
  if (!names.has(name)) return name;
  let number = 2;
  while (names.has(numbered(name, number))) number += 1;
  return numbered(name, number);
}

/** The name with a number, cut so it still fits {@link NAME_MAX}. */
function numbered(name: string, number: number): string {
  const suffix = ` (${String(number)})`;
  return `${cutText(name, NAME_MAX - suffix.length).trimEnd()}${suffix}`;
}
