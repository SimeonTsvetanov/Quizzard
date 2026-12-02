// The heroes' chunk (run.ts and audience.ts import it lazily): their stylesheet — through the creator's own
// styles/heroes.css, so the app's build scopes it to the quiz mini-app like play.css — and their API. The /mascots
// playground's own build bundles this module too, for `lab`; the app's chunk drops `lab` (nothing in the app reads it).
import "../styles/heroes.css";

export { heroes } from "@simeonts/quizzard-quiz-player/heroes";
export * as lab from "@simeonts/quizzard-quiz-player/heroes-lab";
