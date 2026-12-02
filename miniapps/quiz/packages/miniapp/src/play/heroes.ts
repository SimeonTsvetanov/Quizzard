// The heroes' chunk (run.ts and audience.ts import it lazily): their stylesheet — through the creator's own
// styles/heroes.css, so the app's build scopes it to the quiz mini-app like play.css — and their API. The /mascots
// playground (mascots/) imports this same module for `lab` too, so it reuses the chunk instead of splitting it.
import "../styles/heroes.css";

export { heroes } from "@simeonts/quizzard-quiz-player/heroes";
export * as lab from "@simeonts/quizzard-quiz-player/heroes-lab";
