// The caption line under the hero stage as data (heroes PLAN §1.2, §4): a caption is a text key with the
// teams and place it names — the words (EN/BG, team names, the attacker's own magic) are filled in by the
// stage. The merge pass keeps captions readable: each stays up T.captionDwell; one that comes sooner waits at
// most T.captionLag, else it joins the one on screen ("A · B", at most two). Pure.
import { T } from "./route.ts";

/** One caption: a key of the heroes' words and the values it names (team ids, a place). */
export type Caption =
  | { readonly key: "scene.enter" | "scene.off" | "scene.edge" | "scene.getup" | "scene.sulk" | "scene.exit"; readonly a: string }
  | { readonly key: "scene.push" | "scene.magic"; readonly a: string; readonly b: string; readonly place: number }
  | { readonly key: "scene.toPlace" | "scene.stepIn"; readonly a: string; readonly place: number }
  | { readonly key: "scene.landOn" | "scene.fist"; readonly a: string; readonly b: string };

/** What the merge pass needs of a caption op: when it shows, its order of creation, and its captions. */
export interface TimedCaption {
  /** Plan ms. */
  readonly t: number;
  /** Order of creation: breaks ties of `t`. */
  readonly n: number;
  /** One caption, or two shown together. */
  readonly parts: readonly Caption[];
}

/** The most captions shown together. */
export const MAX_CAPTION_PARTS = 2;

/** Sorts by time, then by order of creation. */
export function byTime(a: { readonly t: number; readonly n: number }, b: { readonly t: number; readonly n: number }): number {
  return a.t - b.t || a.n - b.n;
}

/**
 * Times the captions of a scene: in event order, each stays up T.captionDwell; one that comes sooner is moved
 * to the end of that dwell when the wait is at most T.captionLag, else it is merged into the caption on screen
 * (once; a caption that already holds two moves the next one on by T.captionLag). Captions never lengthen a
 * scene by themselves (the schedule caps what the last one adds).
 * @param captions - caption ops in any order
 * @returns the kept ops in event order (merged ones carry both parts; the joined op is dropped)
 */
export function mergeCaptions<C extends TimedCaption>(captions: readonly C[]): C[] {
  const kept: C[] = [];
  for (const caption of [...captions].sort(byTime)) {
    const last = kept.at(-1);
    let t = caption.t;
    if (last !== undefined && t < last.t + T.captionDwell) {
      if (last.t + T.captionDwell - t <= T.captionLag) t = last.t + T.captionDwell;
      else if (last.parts.length < MAX_CAPTION_PARTS) {
        kept[kept.length - 1] = { ...last, parts: [...last.parts, ...caption.parts] };
        continue;
      } else t += T.captionLag;
    }
    kept.push({ ...caption, t });
  }
  return kept;
}
