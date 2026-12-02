// Entry of the unlisted /mascots playground page (app/mascots/index.html, built by vite.mascots.config.ts apart from
// the app; DECISIONS 2026-12-01, brief M-01): the shell's tokens, base styles and fonts, and the quiz mini-app's
// playground with the player's stage and heroes.
import "../styles/mascots-page.css";
import { mountMascots } from "@simeonts/quizzard-quiz-miniapp/mascots";

const root = document.querySelector<HTMLElement>("[data-mascots]");
if (root !== null) mountMascots(root);
