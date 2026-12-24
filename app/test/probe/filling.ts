// Entry of the fill probe page (app/test/probe/filling.html, agents media PLAN MD-05): the quiz mini-app's fill probe.
import { mountFillProbe } from "@simeonts/quizzard-quiz-miniapp/fill-probe";

const root = document.querySelector<HTMLElement>("[data-fill-probe]");
if (root !== null) void mountFillProbe(root);
