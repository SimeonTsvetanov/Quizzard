// Help of the Answer sheet (contract `HelpSection`): Quizmage's Help dialog loads it lazily (`MiniAppEntry.help`, through
// {@link loadHelp}) — English here, every other language in a chunk of its own (help-<lang>.ts), so only the language on
// show is loaded (languages PLAN G-07). UI labels are quoted exactly as in i18n/en.ts, bg.ts and de.ts.
import type { HelpSection, Lang } from "./contract.ts";

/** What `MiniAppEntry.help` hands the shell: English (its fallback) and the language asked for. */
export interface SheetHelp {
  readonly default: { readonly en: HelpSection } & Partial<Record<Lang, HelpSection>>;
}

/** Quick-start steps, every feature and the FAQ in English; every language keeps the same number of items (game.test.ts). */
const HELP_EN: HelpSection = {
  steps: [
    "Write your team's answer on the first line. On a phone, a tap opens a big box above the keyboard: Enter starts a new line of the answer, “Next” goes to the next one. On a computer, Enter goes to the next answer and Shift+Enter starts a new line. Tap “Add an answer” for another question.",
    "When the answers are read out, tap ✓ for a right answer or ✗ for a wrong one.",
    "The round's points are on the right of its name and the total of the whole game is at the top right.",
    "Tap + next to the round numbers at the top when the next round starts. Tap a number to go back to that round.",
  ],
  features: [
    { name: "What a line brings", text: "The number at the end of each line is what that line brings: 0 for a wrong answer, the round's points for a right one. The numbers of the marked lines add up to the round." },
    { name: "Points of a round", text: "Every right answer gives 1 point. If a whole round gives something else, change the number after “A right answer gives”, for example 2; every line of that round follows." },
    { name: "Different points for one question", text: "Type the points at the end of a line, for example 6 or 0.5: the line counts as right with those points and gets a green edge. Typing 0 marks it wrong." },
    { name: "Bonus points", text: "“Bonus points” under a round adds extra points to it, or takes some away with a minus, for example −1." },
    { name: "Round names", text: "A round can have a name such as “History”; it is optional." },
    { name: "Earlier rounds", text: "Each round is a number at the top with its points under it. Tap it to open that round and fix an answer, a mark or the points; the total follows at once." },
    { name: "Move an answer", text: "Hold a line's number and drag it up or down to move the whole answer; the numbers follow. You can also tap a number, then the number of the place where it should go, or press Arrow Up or Arrow Down on it." },
    { name: "Hide your answers", text: "Tap the eye at the top of the round (“Hide answers”) to blur what you wrote, so nobody next to you can read it; marks and points stay readable. Tap it again to show the answers. This device remembers your choice." },
    { name: "Saved on this device", text: "The game stays in this browser until you clear it, also when you close the app or lose the connection." },
  ],
  faq: [
    { q: "How do I remove a line I added by mistake?", a: "On a phone, tap the line, then the bin at the top right of the box and “Remove”. On a computer, click the bin next to “Add an answer” (“Remove answers”), then the red − on the line, then “Done”. “Undo” brings a removed line back for a few seconds. An emptied line stays until you remove it." },
    { q: "I have more rounds than fit at the top. How do I reach them?", a: "Swipe the row of round numbers sideways, or tap the arrow at its end. The + for a new round is always there. A game can have up to 1,000 rounds." },
    { q: "How do I delete a round?", a: "Open the round and tap “Delete round” at the bottom, then confirm. “Undo” brings it back for a few seconds." },
    { q: "How do I start a new game?", a: "Tap the eraser at the top (“Clear game”) and confirm. “Undo” brings the game back for a few seconds." },
    { q: "Can the other teams see my sheet?", a: "No. It is stored only in this browser on your device and is not sent anywhere." },
  ],
};

/** How each other language's Help is fetched: a chunk per language, named so `pnpm size` counts it for that language only. */
const LOADERS: Readonly<Record<Exclude<Lang, "en">, () => Promise<HelpSection>>> = {
  bg: () => import("./help-bg.ts").then((module) => module.helpBg),
  de: () => import("./help-de.ts").then((module) => module.helpDe),
};

/**
 * Loads the Help of the language on show, with English beside it.
 * @param lang - the shell's language when Help opens
 * @throws {@link Error} when the language's chunk does not arrive (the shell then leaves this section out)
 */
export async function loadHelp(lang: Lang): Promise<SheetHelp> {
  if (lang === "en") return { default: { en: HELP_EN } };
  return { default: { en: HELP_EN, [lang]: await LOADERS[lang]() } };
}
