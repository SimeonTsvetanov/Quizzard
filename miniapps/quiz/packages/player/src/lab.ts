// The /mascots playground's door into the player's main code (DECISIONS 2026-12-01, brief M-01): the real stage,
// its environment and a game, so the playground plays the real scenes on a small fake game instead of a copy of
// them. Only the playground imports it (the creator's src/play/mascots/, an entry of its own); the exported page and
// the app's Play never do, so nothing here changes their size.
export { createGame } from "./game/create.ts";
export type { GameState, Team } from "./game/state.ts";
export { createEnv } from "./env.ts";
export { createCast } from "./hero-cast.ts";
export { createStage, type Stage } from "./ui/stage.ts";
export { MASCOTS, type HeroId, type Mascot } from "./mascots.ts";
