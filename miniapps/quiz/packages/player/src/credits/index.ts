/**
 * `@simeonts/quizzard-quiz-player/credits` — the list of a quiz's free files with their authors and licences (core
 * credits.ts says what is in it), drawn the same in the player's menu, in the exported page and on the quiz's page of
 * the creator. Every word of a credit is a stranger's: it goes in as text, kept apart from the words around it (`bdi`:
 * a name in Arabic does not turn the line), and a link is made only of an address the core has checked.
 */
import { type CreditFact, type MediaCredit, clockText } from "@simeonts/quizzard-quiz-core/play";
import type { Lang } from "../hero-types.ts";
// Through the render entry, as the creator imports it: a lazy chunk that reached only this helper would cut the creator's
// first-open chunks in two (as kit.ts).
import { h } from "../render/index.ts";
import { CREDITS_WORDS } from "./words.ts";

export { CREDITS_WORDS, type CreditsWords } from "./words.ts";

/** A licence or a source: a link in a new tab, so a running game stays where it is; plain text without an address. */
function factNode({ text, url }: CreditFact): HTMLElement {
  const words = h("bdi", {}, text);
  return url === undefined ? words : h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, words);
}

/** “Title” by Author. */
function workLine({ title, author }: MediaCredit, lang: Lang): HTMLElement {
  const { quotes: [open, close], by } = CREDITS_WORDS[lang];
  const line = h("p", { "data-credit-work": "" });
  if (title !== undefined) line.append(open, h("bdi", {}, title), close);
  if (title !== undefined && author !== undefined) line.append(` ${by} `);
  if (author !== undefined) line.append(h("bdi", {}, author));
  return line;
}

/** Licence · Source; `null` when there is nothing to say. */
function factsLine({ facts }: MediaCredit): HTMLElement | null {
  return facts.length === 0 ? null : h("p", { "data-credit-facts": "" }, ...facts.map(factNode).flatMap((part, index) => (index === 0 ? [part] : [" · ", part])));
}

/** "cut to 0:00–0:20", on a line of its own: after the links it would be left behind a lone dot on a phone. */
function cutLine({ cut }: MediaCredit, lang: Lang): HTMLElement | null {
  return cut ? h("p", { "data-credit-cut": "" }, CREDITS_WORDS[lang].cutTo(clockText(cut.from), clockText(cut.to))) : null;
}

/**
 * Draws the credits.
 * @param credits - from the core's `creditsOf`
 * @param lang - the language of the words around them
 * @param className - the list's class: the player and the creator each have their own look
 */
export function creditsList(credits: readonly MediaCredit[], lang: Lang, className: string): HTMLElement {
  // The list may scroll: with no link to step through it takes the focus itself, so the keyboard reaches its end.
  const hasLink = credits.some(({ facts }) => facts.some(({ url }) => url !== undefined));
  return h("ul", { class: className, "data-credits": "", ...(hasLink ? {} : { tabindex: "0" }) }, ...credits.map((credit) => {
    const lines = [factsLine(credit), cutLine(credit, lang)].filter((line) => line !== null);
    return h("li", {}, workLine(credit, lang), ...lines);
  }));
}
