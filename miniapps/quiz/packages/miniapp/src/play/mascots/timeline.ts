// The clock of a hero's art in the /mascots playground: its CSS animations (rig.css + pack.css, chosen by the
// root's `data-anim`) read through the Web Animations API, to slow them down, freeze them and scrub them. Never the
// player's own play(): its timers run on the wall clock and would end a slowed animation early.

/** How long one look at an animation lasts in ms: a one-shot's whole motion, a loop's longest cycle. */
export function lengthOf(art: Element): number {
  let longest = 0;
  for (const animation of art.getAnimations({ subtree: true })) {
    const timing = animation.effect?.getComputedTiming();
    if (timing === undefined) continue;
    const end = Number(timing.endTime);
    const cycle = Number(timing.duration) + (timing.delay ?? 0);
    longest = Math.max(longest, Number.isFinite(end) ? end : cycle);
  }
  return Math.round(longest);
}

/**
 * Starts an animation from its beginning: `data-anim` set again after a style flush (as the player does).
 * @param art - the `.ch` root
 * @param name - the animation
 */
export function restart(art: SVGSVGElement, name: string): void {
  art.dataset["anim"] = "";
  art.getBoundingClientRect();
  art.dataset["anim"] = name;
}

/**
 * Sets the speed of everything the art plays.
 * @param art - the `.ch` root
 * @param rate - 1 = real time, 0.25 = four times slower
 */
export function setRate(art: Element, rate: number): void {
  for (const animation of art.getAnimations({ subtree: true })) animation.playbackRate = rate;
}

/**
 * Freezes everything the art plays at one moment.
 * @param art - the `.ch` root
 * @param ms - the moment, from the start of the animation
 */
export function freezeAt(art: Element, ms: number): void {
  for (const animation of art.getAnimations({ subtree: true })) {
    animation.pause();
    animation.currentTime = ms;
  }
}

/**
 * Tells whether the scrub froze the art.
 * @param art - the `.ch` root
 */
export function isPaused(art: Element): boolean {
  return art.getAnimations({ subtree: true }).some((animation) => animation.playState === "paused");
}

/**
 * Lets frozen animations run on from where they are.
 * @param art - the `.ch` root
 */
export function resume(art: Element): void {
  for (const animation of art.getAnimations({ subtree: true })) animation.play();
}

/**
 * Resolves when the art's finite animations are over (a one-shot's motion); at once when it has none.
 * @param art - the `.ch` root
 */
export async function finished(art: Element): Promise<void> {
  const finite = art.getAnimations({ subtree: true }).filter((animation) => Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)));
  await Promise.allSettled(finite.map((animation) => animation.finished));
}

/** Whether the person asked for reduced motion: the rig then shows each animation's end pose. */
export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
