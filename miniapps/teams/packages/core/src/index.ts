/**
 * @simeonts/teamsync-random-team-generator-core — TeamSync's pure logic. No DOM, no I/O.
 * Used by the app and the MCP server (docs/PLAN.md §1).
 */
export type { Result } from "./result.js";
export { FOLLOWERS, FOLLOWERS_CHEAT, MAX_NAMES, MAX_NAME_LENGTH, expandFollowers, isFollowersLine, namesFromSharedText, parseNames, repeatedNames, splitNames, type NamesErrorCode } from "./names.js";
export { MAX_TEAMS, MIN_TEAMS, TeamsInput, cryptoRandomInt, makeTeams, shuffle, type RandomInt, type TeamsErrorCode } from "./teams.js";
export { englishLabels, formatTeams, type FormatLabels } from "./format.js";
export { MAX_ATTRIBUTION_NAME_LENGTH, MAX_ATTRIBUTION_URL_LENGTH, attributionName, parseAttribution, type Attribution } from "./attribution.js";
export { MAX_SHUFFLE_COUNT, nextShuffleCount, normalizeRosterName, parseShuffleCount, rosterFingerprint, type ShuffleCount } from "./shuffle-count.js";
export { parseSavedTeams, type SavedTeams } from "./saved-teams.js";
