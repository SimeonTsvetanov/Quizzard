// The mark of the heroes' code: the `data-qh` value of every root the heroes add to a page. It lives in
// heroes/ alone, so the text is in a bundle only when the heroes' code is: build.ts and scripts/size-check.ts
// look for it to prove the player's main script and the app's first loads carry no hero (heroes PLAN §1.5–1.6).

/** The `data-qh` value of every heroes root, and the text that marks a bundle as carrying the heroes. */
export const HEROES_MARK = "quizzard-heroes";
