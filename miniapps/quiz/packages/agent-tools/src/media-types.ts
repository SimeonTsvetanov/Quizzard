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

/** What a change of a question's file says about taking it back. */
export interface TakenBack {
  /**
   * The file the place had before cannot be read on the device any more, so the app offers no Undo and no Restore for
   * it; left out when the change can be taken back.
   */
  readonly isFinal?: true;
}

/** Why the app changed nothing about a clip: the quiz or the question is gone, or the app cannot take a change now. */
export interface MediaRefused {
  readonly ok: false;
  readonly reason: "gone" | "busy" | "space";
}

/**
 * Why a free clip is not in its place though the question waits for it by now (the write happened: none of these is a
 * refusal). A {@link FreeState} is final: the person is asked for a file of their own. After `busy`, `offline`, `space`,
 * `quiz-full` and `slow` the app tries again while it is open: Wikimedia asked to wait, no connection, no room on the
 * device or in the quiz, or the clip takes longer than a call may. `failed`: something broke on the device; `stopped`:
 * the fetch was ended (the session, the caller); `changed`: the person changed the place meanwhile; `tap`: nothing is
 * downloaded for this quiz before the person says so in the app (it came from a file, the connection saves data, or
 * this visit has fetched its share of clips).
 */
export type FreeMiss = FreeState | "busy" | "offline" | "space" | "quiz-full" | "slow" | "failed" | "stopped" | "changed" | "tap";

/** What became of asking for a file: the person is asked, its free clip is in place, or that clip cannot be had now. */
export type MediaSetOutcome =
  | ({
      readonly ok: true;
      readonly state: "asked";
      /** What the question showed until now and no longer does, when asking took it off: the person's picture or film. */
      readonly lost?: "image" | "video" | "audio";
    } & TakenBack)
  | ({
      readonly ok: true;
      readonly state: "filled";
      readonly entry: MediaEntry;
      /** What is not as it was asked: the file ends earlier. (A part this browser cannot cut is never taken whole: `cannot-cut`.) */
      readonly note: "shorter" | null;
      /** No part was asked for and the clip is long: only its first minute was kept. */
      readonly isFirstMinute: boolean;
    } & TakenBack)
  | ({
      readonly ok: true;
      readonly state: "missed";
      readonly reason: FreeMiss;
      /** The free clip's length in seconds, when the reason is about it (`too-short`). */
      readonly seconds?: number;
      /** As in `asked`. */
      readonly lost?: "image" | "video" | "audio";
    } & TakenBack)
  | MediaRefused;

/**
 * What became of cutting the clip a question has. `late`: it takes longer than a call may and goes on by itself.
 * `cannot-cut`: this browser has no way to. `too-short`: the part is shorter than a cut may be, or past the clip's end.
 * `changed`: the question has another clip by now. `failed`: the clip could not be read or written. `cutting`: another
 * cut an assistant asked for still runs (one at a time). `nothing-to-cut`: the part is the whole clip.
 */
export type MediaCutOutcome =
  | ({ readonly ok: true; readonly state: "cut"; readonly entry: MediaEntry } & TakenBack)
  | { readonly ok: true; readonly state: "late" }
  | MediaRefused
  | { readonly ok: false; readonly reason: "cannot-cut" | "too-short" | "too-big" | "changed" | "failed" | "cutting" | "nothing-to-cut" };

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
export type MediaSearchOutcome = { readonly ok: true; readonly files: readonly FreeFile[] } | { readonly ok: false; readonly reason: "busy" | "offline" | "slow" | "failed" };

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
  remove(spot: MediaSpot): Promise<({ readonly ok: true } & TakenBack) | MediaRefused>;
  /** Searches Wikimedia Commons: one request, files the app can fetch. */
  search(query: string, type: "audio" | "video"): Promise<MediaSearchOutcome>;
}
