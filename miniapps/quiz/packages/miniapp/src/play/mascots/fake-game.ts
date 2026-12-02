// The /mascots playground's small fake game (brief M-01): a quiz of six one-question rounds and a tiebreak, its
// teams with the mascots and colours picked on the page, and for each scene the game just before it and the game
// on its screen. The real stage draws both, so the real views and the real heroes' scenes play (nothing is copied
// from the player). Pure data; the scene seed is handed in (the heroes' own `sceneSeed`).
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { createGame, type GameState, type HeroId, type Team } from "@simeonts/quizzard-quiz-player/lab";

/** The scenes the playground plays, in the order of the page. */
export const SCENES = [
  { id: "entrance", name: "First points", text: "The board after the first round with points: the heroes walk on to their places." },
  { id: "push", name: "Places swap, push first", text: "The board after a round that swaps neighbours: the first takeover is a push, the next one magic." },
  { id: "magic", name: "Places swap, magic first", text: "The same swap seeded the other way: the first takeover is magic, the next one a push." },
  { id: "level", name: "Level on one block", text: "Two teams draw level on first place and hop onto block 1 together." },
  { id: "tie", name: "Tie standoff", text: "The tie screen: the teams level on first place face each other." },
  { id: "ceremony", name: "Award ceremony", text: "The final result: the podium, the trophy and the applause." },
  { id: "march", name: "Tiebreak march", text: "The shootout opens: the level teams march to the line." },
] as const;

/** A scene's id. */
export type SceneId = (typeof SCENES)[number]["id"];

/** One team of the fake game as the page picks it: its hero and its colour (0–11). */
export interface LabTeam {
  readonly hero: HeroId;
  readonly colour: number;
}

/** What a scene shows: the game on the screen before (drawn first, at rest) and the game on the scene's screen. */
export interface SceneGames {
  readonly before: GameState;
  readonly after: GameState;
}

/** The rounds that can carry the swap: a later one with the same change seeds another mix of push and magic. */
const ROUNDS = 6;

/** One standard round `r<n>` with one question. */
function labRound(n: number): Round {
  return {
    id: `r${String(n)}`,
    kind: "standard",
    name: `Round ${String(n)}`,
    defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
    questions: [{ id: `q${String(n)}`, kind: "text", prompt: `Question ${String(n)}`, answer: { type: "open", text: "Answer" } }],
  };
}

/** The fake quiz: six rounds and a tiebreak with one closest-number question. */
export function labFile(): QuizFile {
  const tiebreak: Round = {
    id: "tb", kind: "tiebreak", name: "Tiebreak",
    defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
    questions: [{ id: "tb1", kind: "text", prompt: "How many?", answer: { type: "number", value: 42 } }],
  };
  const rounds = Array.from({ length: ROUNDS }, (_, index) => labRound(index + 1));
  return {
    format: "quizzard-quiz",
    version: 1,
    media: [],
    quiz: { id: "mascots", name: "Mascots", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", language: "en", settings: { teams: 4 }, rounds: [...rounds, tiebreak] },
  };
}

/**
 * Names the teams after their heroes; a hero picked twice gets a number ("Stichy 2").
 * @param teams - the picked teams
 * @param nameOf - a hero's name
 */
export function labTeams(teams: readonly LabTeam[], nameOf: (hero: HeroId) => string): Team[] {
  const seen = new Map<string, number>();
  return teams.map(({ hero, colour }, index) => {
    const count = (seen.get(hero) ?? 0) + 1;
    seen.set(hero, count);
    const name = count > 1 ? `${nameOf(hero)} ${String(count)}` : nameOf(hero);
    return { id: `t${String(index + 1)}`, name, hero, colour };
  });
}

/** Points per team: each team 4 more than the next (t1 best), so no two are level. */
function spread(teams: readonly Team[]): Record<string, number> {
  return Object.fromEntries(teams.map((team, index) => [team.id, 4 * (teams.length - index)]));
}

/** A round's points that swap each pair of neighbours (t2 passes t1, t4 passes t3 …). */
function swap(teams: readonly Team[]): Record<string, number> {
  return Object.fromEntries(teams.map((team, index) => [team.id, index % 2 === 1 ? 6 : 0]));
}

/** A round's points that bring t2 level with t1. */
function level(teams: readonly Team[]): Record<string, number> {
  return Object.fromEntries(teams.map((team, index) => [team.id, index === 1 ? 4 : 0]));
}

/**
 * Returns the team ids best first by their points, teams level in the order they were entered (as the standings).
 * @param teams - the teams
 * @param points - the points per team id
 */
export function orderOf(teams: readonly Team[], points: Readonly<Record<string, number>>): string[] {
  return teams.map((team) => team.id).sort((a, b) => (points[b] ?? 0) - (points[a] ?? 0));
}

/**
 * Returns the round that carries the swap, so that its first takeover is the one asked for: magic for an odd seed,
 * push for an even one (the planner's "mixed").
 * @param teams - the teams
 * @param first - the first takeover wanted
 * @param seedOf - the heroes' scene seed
 */
export function swapRound(teams: readonly Team[], first: "push" | "magic", seedOf: (roundId: string, prev: readonly string[], next: readonly string[]) => number): string {
  const before = spread(teams);
  const gained = swap(teams);
  const prev = orderOf(teams, before);
  const next = orderOf(teams, Object.fromEntries(teams.map((team) => [team.id, (before[team.id] ?? 0) + (gained[team.id] ?? 0)])));
  const wanted = first === "magic" ? 1 : 0;
  const rounds = Array.from({ length: ROUNDS - 1 }, (_, index) => `r${String(index + 2)}`);
  return rounds.find((id) => seedOf(id, prev, next) % 2 === wanted) ?? "r2";
}

/** A screen's index in the game; the title (0) when the quiz has none of that name. */
function screenIndex(state: GameState, screen: string, roundId?: string): number {
  return Math.max(0, state.screens.findIndex((one) => one.screen === screen && (roundId === undefined || one.roundId === roundId)));
}

/** The points and the screen of each scene. */
function sceneSetup(id: SceneId, teams: readonly Team[], seedOf: Parameters<typeof swapRound>[2]): { scores: GameState["scores"]; screen: string; roundId?: string } {
  switch (id) {
    case "entrance": return { scores: { r1: spread(teams) }, screen: "board", roundId: "r1" };
    case "push":
    case "magic": {
      const roundId = swapRound(teams, id, seedOf);
      return { scores: { r1: spread(teams), [roundId]: swap(teams) }, screen: "board", roundId };
    }
    case "level": return { scores: { r1: spread(teams), r2: level(teams) }, screen: "board", roundId: "r2" };
    case "tie": return { scores: { r1: spread(teams), r2: level(teams) }, screen: "tie" };
    case "ceremony": return { scores: { r1: spread(teams) }, screen: "final" };
    case "march": return { scores: { r1: spread(teams), r2: level(teams) }, screen: "shootout", roundId: "tb" };
  }
}

/**
 * Returns the two games a scene is played from: on arrival at the scene's screen from the screen before, the stage
 * plays its scene once (heroes PLAN §3.1).
 * @param id - the scene
 * @param teams - the game's teams (2–12)
 * @param seedOf - the heroes' scene seed
 */
export function sceneGames(id: SceneId, teams: readonly Team[], seedOf: Parameters<typeof swapRound>[2]): SceneGames {
  const game = createGame(labFile(), { teamName: (n) => `Team ${String(n)}` });
  const { scores, screen, roundId } = sceneSetup(id, teams, seedOf);
  const after: GameState = { ...game, heroes: true, teams, nextTeam: teams.length + 1, scores, index: screenIndex(game, screen, roundId) };
  // The board's own round comes after its score entry; the tie, the final and the march after the last board.
  const index = screen === "board" ? after.index - 1 : screenIndex(game, "board", `r${String(ROUNDS)}`);
  return { before: { ...after, index }, after };
}
