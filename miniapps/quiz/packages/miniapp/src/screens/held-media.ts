// The media of a slide shown outside a game — the editor's live preview, the Preview screen —, with Quizmage's automatic
// updates held while a clip plays (code review 2026-12-15): those screens are not immersive, and a tool left alone takes
// a waiting version by a reload, which would cut the clip off. The hold ends when the clip pauses — also by a pause from
// outside the page (a lock-screen or headset control, iOS pausing a video in a hidden page) —, ends, fails or the screen
// is left.
import { type LocalMedia, createLocalMedia } from "@simeonts/quizzard-quiz-player/render";
import type { HoldUpdates } from "../dom/update-hold.ts";

/**
 * Creates a slide's own media link that holds updates while a clip plays.
 * @param hold - the host's update hold (dom/update-hold.ts `updateHold`)
 * @param root - the screen the slide is drawn in: a clip that fails to load there, or that something outside the page
 *   paused, stops playing in the model too (its element says nothing else, and the hold would stay)
 * @param signal - ends the watch of `root` with the screen
 */
export function createHeldMedia(hold: HoldUpdates, root: HTMLElement, signal: AbortSignal): LocalMedia {
  let release: (() => void) | null = null;
  const media = createLocalMedia({
    onPlaying: (isPlaying) => {
      if (isPlaying) {
        release ??= hold();
        return;
      }
      release?.();
      release = null;
    },
  });
  // `error` and `pause` do not bubble; the capture phase passes the screen on its way to the clip.
  root.addEventListener("error", (event) => { if (event.target instanceof HTMLMediaElement) media.command("pause"); }, { capture: true, signal });
  root.addEventListener("pause", (event) => { if (isPausedFromOutside(event.target)) media.command("pause"); }, { capture: true, signal });
  return media;
}

/**
 * Tells whether a clip's `pause` leaves it paused for good: not its end (a clip that ends fires `pause` first; `ended`
 * follows and is the model's), and not a pause already overtaken by a play (a quick pause and play of its own: the event
 * comes a task later, when the element plays again). The model's own pause makes the element pause too; its `pause` then
 * finds the model paused already, which changes nothing — no loop through `sync`.
 */
function isPausedFromOutside(target: EventTarget | null): boolean {
  return target instanceof HTMLMediaElement && target.paused && !target.ended;
}
