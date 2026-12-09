// The /mascots playground's door into the heroes (DECISIONS 2026-12-01, brief M-01): the parts the API of
// hero-types.ts keeps to itself — the rig's animations, a drawing read and copied, the team colours, the words of
// the families and the scene seed. The creator's play/heroes.ts re-exports it, so the playground gets it from the
// app's own heroes chunk; the exported page's heroes bundle (standalone.ts) never imports it.
export { cloneArt, readArt, type Art } from "./art/markup.ts";
export { HEROES, TEAM_COLOURS, type HeroEntry, type TeamColour } from "./catalogue.ts";
export { sceneSeed } from "./director/order.ts";
export { createFigure, createHeroArt, paintTeam } from "./rig/figure.ts";
export { ANIMATIONS, play, prefersReducedMotion, stopAnimation, type AnimationName } from "./rig/play.ts";
export { bg as bgWords } from "./words/bg.ts";
export { de as deWords } from "./words/de.ts";
export { en as enWords } from "./words/en.ts";
