// The credits of the quiz's free files as a dialog of the player (agents media PLAN MD-14): opened from the menu, in the
// app and in the exported page, which has them inside and needs no network for the list itself.
import { type MediaCredit, creditsOf } from "@simeonts/quizzard-quiz-core/play";
import { CREDITS_WORDS, creditsList } from "../credits/index.ts";
import { h } from "../render/h.ts";
import type { PlayEnv } from "../views/context.ts";

/** What the menu shows of the credits: their name, and the way to open them. */
export interface CreditsDoor {
  readonly title: string;
  readonly open: () => void;
}

function openCredits({ lang, openDialog }: PlayEnv, credits: readonly MediaCredit[]): void {
  const { title, hint } = CREDITS_WORDS[lang];
  openDialog?.("credits", title, () => ({ content: [h("p", { class: "qp-menu-note" }, hint), creditsList(credits, lang, "qp-credits")] }));
}

/**
 * The way to the credits of the game's quiz.
 * @param env - the quiz, its language and how a dialog is opened
 * @returns `null` for a quiz whose files are all the person's own, and in a window that opens no dialogs
 */
export function creditsDoor(env: PlayEnv): CreditsDoor | null {
  const credits = creditsOf(env.file.quiz, env.file.media);
  if (credits.length === 0 || !env.openDialog) return null;
  return { title: CREDITS_WORDS[env.lang].title, open: () => { openCredits(env, credits); } };
}
