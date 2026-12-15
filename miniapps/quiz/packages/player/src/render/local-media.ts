// Media that nobody else drives: the creator's live preview and its Preview screen show a slide with
// no game behind it, so the slide's own buttons are the whole story. The same commands, the same
// state (core `playbackStep`) — only here it lives and ends with the slide.
import { type Playback, RESTING_PLAYBACK, playbackStep } from "@simeonts/quizzard-quiz-core/play";
import type { DrawnMedia, SlideMedia } from "./registry.ts";

/** Slide media that drives itself. */
export interface LocalMedia extends SlideMedia {
  /** Stops what plays and forgets the slide; call before the slide is thrown away. */
  stop(): void;
}

/** What the owner of a {@link LocalMedia} hears besides the slide. */
export interface LocalMediaOptions {
  /**
   * Called when a clip starts playing (`true`) and when it no longer plays (`false`: paused, ended, refused for lack of
   * a tap, stopped): the creator holds its host's updates meanwhile, as a reload would cut the clip off.
   */
  readonly onPlaying?: (isPlaying: boolean) => void;
}

/**
 * Creates the media link of one self-driven slide (or of several shown one after another).
 * @param options - who hears when a clip plays
 */
export function createLocalMedia({ onPlaying }: LocalMediaOptions = {}): LocalMedia {
  let state: Playback = RESTING_PLAYBACK;
  const drawn = new Set<DrawnMedia>();
  const move = (next: Playback): void => {
    const wasPlaying = state.status === "playing";
    state = next;
    if (wasPlaying !== (next.status === "playing")) onPlaying?.(!wasPlaying);
  };
  return {
    command(command) {
      const next = playbackStep(state, command);
      if (next === state) return;
      move(next);
      for (const part of drawn) part.sync(state);
    },
    mount(part) {
      drawn.add(part);
      part.sync(state);
    },
    stop() {
      for (const part of drawn) part.destroy();
      drawn.clear();
      move(RESTING_PLAYBACK);
    },
  };
}
