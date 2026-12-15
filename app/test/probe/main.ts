// Entry of the marking probe page (app/test/probe/marking.html, online PLAN ON-07a): the shell's tokens, base styles and
// fonts — the /mascots page's stylesheet, which is exactly those — and the quiz mini-app's marking probe.
import "../../src/styles/mascots-page.css";
import { mountMarkingProbe } from "@simeonts/quizzard-quiz-miniapp/marking-probe";

const root = document.querySelector<HTMLElement>("[data-marking-probe]");
if (root !== null) mountMarkingProbe(root);
