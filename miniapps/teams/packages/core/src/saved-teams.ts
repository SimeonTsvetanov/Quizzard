// The teams on screen as the team screen keeps them on the device (Quizmage DECISIONS 2026-12-14): read back after a
// reload — an update, or the phone discarding a page out of sight — so the teams made are still there. Storage is not
// trusted: a value that is not a possible result is dropped. Used by the team screen (miniapp `state.ts`).
import * as z from "zod";
import { MAX_NAMES, MAX_NAME_LENGTH } from "./names.js";
import { MAX_SHUFFLE_COUNT } from "./shuffle-count.js";
import { MAX_TEAMS, MIN_TEAMS } from "./teams.js";

/** The last teams made, with the shuffle count Copy and Share name with them. */
export interface SavedTeams {
  /** The teams, each a non-empty list of names, as `makeTeams` made them. */
  readonly teams: string[][];
  /** The shuffle count of these teams; null when the count is off. */
  readonly shuffleCount: number | null;
}

const SavedTeamsSchema = z.object({
  teams: z.array(z.array(z.string().max(MAX_NAME_LENGTH).regex(/\S/u)).min(1).max(MAX_NAMES)).min(MIN_TEAMS).max(MAX_TEAMS)
    .refine((teams) => teams.reduce((names, team) => names + team.length, 0) <= MAX_NAMES),
  shuffleCount: z.int().min(1).max(MAX_SHUFFLE_COUNT).nullable(),
});

/**
 * Returns kept teams read from storage, or null when they are missing or not a possible result: MIN_TEAMS…MAX_TEAMS
 * teams of at least one name, names of 1…MAX_NAME_LENGTH characters, at most MAX_NAMES names in all.
 * @param value - anything (storage is not trusted)
 */
export function parseSavedTeams(value: unknown): SavedTeams | null {
  const parsed = SavedTeamsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
