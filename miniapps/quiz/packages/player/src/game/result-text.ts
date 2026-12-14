// The result of a game as text to share (E-05; Moni 2026-12-14: "много по-красиво … с емотиконки, логично"): a
// heading with the quiz's name once, the standings with medals, a closing line and the app's link on its own last line —
// the conventions of Scores' shared leaderboard (miniapps/scores/…/leaderboard-text.ts). Pure: views/final.ts passes
// the words in the quiz's language and the standings exactly as the final screen ranks them. Plain emoji only (no
// joined sequences, no flags): Android, iOS and Windows draw them all.

/** The medals of places 1–3; teams that share a place share its medal. */
const MEDALS = ["🥇", "🥈", "🥉"];

/** One team as the final screen shows it: its place (shared when level), its name and its points in words. */
export interface ResultPlace {
  readonly rank: number;
  readonly name: string;
  readonly points: string;
}

/**
 * What the result says, in the quiz's language: played alone, the one line of the final screen ("I scored 7 of 10
 * points in “Quiz”."); with teams, the heading and the places, or that nobody scored; under them, who won a tie.
 */
export type ResultSummary =
  | { readonly kind: "solo"; readonly line: string }
  | { readonly kind: "none"; readonly heading: string; readonly line: string }
  | {
      readonly kind: "teams";
      readonly heading: string;
      readonly places: readonly ResultPlace[];
      /** The final screen's line for a first place won out of a tie; `shootout` = won on the tiebreak questions. */
      readonly tie: { readonly line: string; readonly isShootout: boolean } | null;
    };

/** Spaces, line and paragraph separators and control characters: each run becomes one space in a name. */
const BREAKS = /[\s\p{Cc}]+/gu;

/**
 * Returns a name on one line: every run of whitespace, line breaks or control characters as one space, trimmed — so a
 * quiz or team name typed or saved with a line break cannot split the one line a team has in the shared text.
 * @param text - the name as saved
 */
export function oneLine(text: string): string {
  return text.replace(BREAKS, " ").trim();
}

/**
 * Returns a team's line: "🥇 Owls — 9 points" on the podium, "4. Bears — 2 points" below it; the name on one line.
 * @param place - the team's place, name and points
 */
export function placeLine({ rank, name, points }: ResultPlace): string {
  return `${MEDALS[rank - 1] ?? `${String(rank)}.`} ${oneLine(name)} — ${points}`;
}

/** The lines above the closing one. */
function resultBody(summary: ResultSummary): string[] {
  switch (summary.kind) {
    case "solo":
      return [`🎯 ${summary.line}`];
    case "none":
      return [`🏆 ${summary.heading}`, "", `😅 ${summary.line}`];
    case "teams": {
      const tie = summary.tie === null ? [] : [`${summary.tie.isShootout ? "⚡" : "👑"} ${summary.tie.line}`];
      return [`🏆 ${summary.heading}`, "", ...summary.places.map(placeLine), ...tie];
    }
  }
}

/**
 * Returns the result to share: what it says, a blank line, the closing line and the link alone on the last line — so a
 * chat app that prints the text never glues the link to a team's points.
 * @param summary - what the result says
 * @param closing - the closing line's words ("Played with Quizmage")
 * @param url - the app's address
 */
export function formatResult(summary: ResultSummary, closing: string, url: string): string {
  return [...resultBody(summary), "", `🧙 ${closing}`, url].join("\n");
}
