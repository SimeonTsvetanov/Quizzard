// "Listen" on a filled row of "Files to add" (agents media SPEC §7): the clip plays right there, one at a time. A sound
// is only heard; a video shows itself in its row while it plays.
import type { MediaEntry } from "@simeonts/quizzard-quiz-core";
import { h } from "../dom/h.ts";

/** Plays one clip at a time. */
export interface Listening {
  /** The row whose clip plays now. */
  readonly key: string | null;
  /** The picture of that clip, for the row to show; `null` for a sound. */
  readonly picture: HTMLVideoElement | null;
  /** Plays a row's clip, or stops it when it plays. */
  toggle(key: string, entry: MediaEntry): void;
  stop(): void;
}

/**
 * Makes the player of a sheet's rows.
 * @param url - a stored file's address, or `null` when the device has it no more
 * @param changed - told when another row's clip plays, or none
 */
export function createListening(url: (id: string) => string | null, changed: () => void): Listening {
  let now: { readonly key: string; readonly media: HTMLMediaElement } | null = null;
  const stop = (): void => {
    if (now === null) return;
    const { media } = now;
    now = null;
    media.pause();
    media.removeAttribute("src");
    changed();
  };
  return {
    get key() { return now?.key ?? null; },
    get picture() { return now?.media instanceof HTMLVideoElement ? now.media : null; },
    toggle(key, entry) {
      const wasOn = now?.key === key;
      stop();
      const src = url(entry.id);
      if (wasOn || src === null) return;
      const media = entry.type === "video" ? h("video", { class: "quiz-wanted-video", playsinline: "" }) : h("audio");
      now = { key, media };
      const isOn = (): boolean => now?.media === media;
      media.addEventListener("ended", () => { if (isOn()) stop(); });
      media.src = src;
      changed();
      // A clip that cannot start: the button goes back to "Listen".
      void media.play().catch(() => { if (isOn()) stop(); });
    },
    stop,
  };
}
