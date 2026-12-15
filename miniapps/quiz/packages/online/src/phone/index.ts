/**
 * `@simeonts/quizzard-quiz-online/phone` — the phone page /join of "Play online" (online ARCHITECTURE §1, §7): the PIN,
 * the team's name and hero, the lobby, coming back after a reload or a lost connection, removed, the game over. Built
 * into its own page by the app (`app/src/join/main.ts`); it imports online-core, the link and, of the player, only
 * `./mascots` and `./hero-stills`.
 */
import "./styles/index.css";

export { type JoinOptions, type JoinPage, LOOK_EVERY_MS, type PageLocation, startJoinPage } from "./join.ts";
