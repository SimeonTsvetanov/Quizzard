// The heroes' chunk (run.ts and audience.ts import it lazily): their stylesheet — through the creator's own
// styles/heroes.css, so the app's build scopes it to the quiz mini-app like play.css — and their API.
import "../styles/heroes.css";

export { heroes } from "@simeonts/quizzard-quiz-player/heroes";
