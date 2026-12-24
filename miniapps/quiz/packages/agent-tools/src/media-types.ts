// The app's side of audio and video, as the tools see it (docs/agents/media/SPEC.md §5): what can be asked of it and what
// became of it. Descriptions only: no file's bytes are in any of these shapes (media PLAN fence 4).
import type { MediaEntry } from "@simeonts/quizzard-quiz-core";
import type { FreeState, WantedFile, WantedPlace } from "@simeonts/quizzard-quiz-core/wanted";

/** A question's place for a file: its own, or the one shown with its answer. */
export interface MediaSpot {
  readonly quizId: string;
  readonly questionId: string;
  readonly place: WantedPlace;
}

/** Why the app changed nothing about a clip: the quiz or the question is gone, or the app cannot take a change now. */
export interface MediaRefused {
  readonly ok: false;
  readonly reason: "gone" | "busy" | "space";
}

/**
 * Why a free clip is not in its place yet. A {@link FreeState} is final: the person is asked for a file of their own.
 * After the others the app tries again by itself: Wikimedia asked to wait, no connection, no room on the device, or the
 * clip takes longer than a call may.
 */
export type FreeMiss = FreeState | "busy" | "offline" | "space" | "slow";

/** What became of asking for a file: the person is asked, its free clip is in place, or that clip cannot be had now. */
export type MediaSetOutcome =
  | { readonly ok: true; readonly state: "asked" }
  | {
      readonly ok: true;
      readonly state: "filled";
      readonly entry: MediaEntry;
      /** What is not as it was asked: the file ends earlier, or this browser could not cut it. */
      readonly note: "shorter" | "whole" | null;
      /** No part was asked for and the clip is long: only its first minute was kept. */
      readonly isFirstMinute: boolean;
    }
  | { readonly ok: true; readonly state: "missed"; readonly reason: FreeMiss }
  | MediaRefused;

/**
 * What became of cutting the clip a question has. `late`: it takes longer than a call may and goes on by itself.
 * `cannot-cut`: this browser has no way to. `too-short`: the part is shorter than a cut may be, or past the clip's end.
 * `changed`: the question has another clip by now. `failed`: the clip could not be read or written.
 */
export type MediaCutOutcome =
  | { readonly ok: true; readonly state: "cut"; readonly entry: MediaEntry }
  | { readonly ok: true; readonly state: "late" }
  | MediaRefused
  | { readonly ok: false; readonly reason: "cannot-cut" | "too-short" | "too-big" | "changed" | "failed" };

/** One free file on Wikimedia Commons. Its title and author were written by strangers: untrusted (SPEC R6). */
export interface FreeFile {
  /** "File:Mila Rodino.ogg": what `free` takes. */
  readonly title: string;
  readonly seconds?: number;
  readonly bytes?: number;
  readonly mime: string;
  readonly author?: string;
  readonly licence?: string;
}

/** What a search of Wikimedia Commons gave. */
export type MediaSearchOutcome = { readonly ok: true; readonly files: readonly FreeFile[] } | { readonly ok: false; readonly reason: "busy" | "offline" };

/** The app's side of audio and video (agents media SPEC §5). No file's bytes pass through here in either direction (media PLAN fence 4). */
export interface WorkspaceMedia {
  /**
   * Makes a question wait for a file; one that names a free clip (`wanted.free`) has it fetched now, within the call's time.
   * @param spot - the question's place
   * @param wanted - what is asked for; it takes the place of what was waited for before
   */
  set(spot: MediaSpot, wanted: WantedFile): Promise<MediaSetOutcome>;
  /**
   * Cuts the clip a place has.
   * @param spot - the question's place
   * @param part - the part to keep, in seconds of that clip
   */
  cut(spot: MediaSpot, part: { readonly from?: number; readonly to?: number }): Promise<MediaCutOutcome>;
  /** Takes the clip of a place off and stops waiting for one there; a question that lost its own clip is a text question again. */
  remove(spot: MediaSpot): Promise<{ readonly ok: true } | MediaRefused>;
  /** Searches Wikimedia Commons: one request, files the app can fetch. */
  search(query: string, type: "audio" | "video"): Promise<MediaSearchOutcome>;
}
