// Who does what in the award ceremony (heroes PLAN §3.6), decided from the final standings alone so every window
// plays the same: every team on first place wins (jumps with the trophy; several share the win), second place
// applauds, third claps sourly (a grumpy hero always does), the others applaud too — and with more than three
// teams the last one sulks. Plus the caption under the podium that says so. Pure.
import type { HeroStanding, Lang } from "../../hero-types.ts";
import { type Part, andList, fill, teamName, wordsOf } from "../words/fill.ts";

/** What a hero does in the ceremony: an animation of the pack. */
export type CeremonyRole = "win" | "clap" | "clap-grumpy" | "sulk";

/** How many lines the caption names besides the winners and the one who sulks: the podium's. */
const PODIUM = 3;

/**
 * Returns what each team's hero does in the ceremony, in the order of the lines.
 * @param lines - the final standings, best first
 * @param grumpy - for each line, whether its hero claps sourly whenever it claps
 */
export function ceremonyRoles(lines: readonly HeroStanding[], grumpy: readonly boolean[]): CeremonyRole[] {
  const last = lines.length > PODIUM ? lines.length - 1 : -1;
  return lines.map((line, index) => {
    if (line.rank === 1) return "win";
    if (index === last) return "sulk";
    return line.rank === PODIUM || grumpy[index] === true ? "clap-grumpy" : "clap";
  });
}

/** The caption's words for each role. */
const ROLE_WORDS = { clap: "clap", "clap-grumpy": "grumpy", sulk: "sulk" } as const;

/**
 * Returns the caption under the podium: "Award ceremony! Owls win the cup, Foxes applaud, Bears clap sourly and
 * Moles sulk." — the winners (several "share the win"), then the rest of the podium by what they do, and the one
 * who sulks; nothing for a game without points.
 * @param lang - the quiz's language
 * @param lines - the final standings, best first
 * @param roles - from {@link ceremonyRoles}
 */
export function ceremonyCaption(lang: Lang, lines: readonly HeroStanding[], roles: readonly CeremonyRole[]): Part[] {
  if (!lines.some((line) => line.total > 0)) return [];
  const words = wordsOf(lang).ceremony;
  const names = (role: CeremonyRole, upTo: number): Part[][] => lines.flatMap((line, index) => (roles[index] === role && index < upTo ? [teamName(lang, line.team.name)] : []));
  const winners = names("win", lines.length);
  const parts: Part[][] = [fill(winners.length > 1 ? words.share : words.win, { a: winners[0] ?? [], list: andList(lang, winners) })];
  // One part per team: a Bulgarian verb agrees with one team ("„Лисици“ ръкопляска"), not with two.
  for (const role of ["clap", "clap-grumpy", "sulk"] as const) {
    for (const name of names(role, role === "sulk" ? lines.length : PODIUM)) parts.push(fill(words[ROLE_WORDS[role]], { a: name }));
  }
  return fill(words.line, { parts: andList(lang, parts) });
}
