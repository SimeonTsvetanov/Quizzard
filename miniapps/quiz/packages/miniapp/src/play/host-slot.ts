// The slot of the online host behind "Play online" (online ARCHITECTURE §2 "Cost"): the player's hooks, passed on to the
// host once its chunk is there (online-host.ts, fetched by the first tap — or before the player starts, for a saved game
// that is online). Until then, and for good when the chunk cannot be fetched, they are the player's own behaviour: a
// saved online game then reads as the plain team game with its points. Used by online-offer.ts; part of the Play chunk.
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import type { OnlineExtension } from "@simeonts/quizzard-quiz-online/host";
import type { ExtensionHost, PlayerExtension, Step } from "@simeonts/quizzard-quiz-player/kit";
import type { App } from "../app/state.ts";
import { isLang } from "../i18n/translate.ts";

/** What the host is built from. */
export interface HostSource {
  readonly app: App;
  readonly quiz: Quiz;
}

/**
 * Returns the game's language as the player picks it: the quiz's when it is one of the three, else English.
 * @param quiz - the quiz played
 */
export function langOf(quiz: Quiz): "en" | "bg" | "de" {
  return isLang(quiz.language) ? quiz.language : "en";
}

/** Fetches the online host's chunk and builds the extension (left out = online-host.ts, the chunk of its own). */
export type HostLoader = (options: HostSource, rooms: string) => Promise<OnlineExtension>;

/** The online host's own chunk (`assets/miniapp-quiz-online-host-*.js`, app/vite.config.ts). */
const loadOnlineHost: HostLoader = (options, rooms) => import("./online-host.ts").then((module) => module.loadHost(options, rooms));

/** The online host behind the player's hooks: loaded once (on the tap, or before the player), then handed every hook. */
export interface HostSlot {
  /** Loads the host; a failed load can be tried again. */
  load(): Promise<OnlineExtension>;
  /** The player's hooks, each passed on to the host once it is there (before that: the player's own behaviour). */
  readonly hooks: Required<Pick<PlayerExtension, "step" | "saved" | "attach">>;
}

/**
 * Returns the slot of the online host: nothing is fetched until `load` is called.
 * @param options - the creator and the quiz
 * @param rooms - the room server's origin
 * @param loader - fetches the host (tests hand in their own)
 */
export function hostSlot(options: HostSource, rooms: string, loader: HostLoader = loadOnlineHost): HostSlot {
  let loading: Promise<OnlineExtension> | null = null;
  let loaded: OnlineExtension | null = null;
  let inner: Step | null = null;
  let wrapped: Step | null = null;
  let host: ExtensionHost | null = null;
  let detach: (() => void) | null = null;
  const load = (): Promise<OnlineExtension> => {
    loading ??= loader(options, rooms).then((extension) => {
      loaded = extension;
      if (inner) wrapped = extension.step(inner);
      if (host) detach = extension.attach(host);
      return extension;
    }, (error: unknown) => {
      loading = null; // a later tap tries again
      throw error;
    });
    return loading;
  };
  const hooks: HostSlot["hooks"] = {
    step: (given) => {
      inner = given;
      wrapped = loaded ? loaded.step(given) : null;
      return (state, action, kinds, quiz) => (wrapped ?? given)(state, action, kinds, quiz);
    },
    saved: { write: (state) => loaded?.saved.write(state) ?? {}, read: (state, saved) => loaded?.saved.read(state, saved) ?? state },
    attach: (given) => {
      host = given;
      if (loaded) detach = loaded.attach(given);
      return () => {
        detach?.();
        detach = null;
        host = null;
      };
    },
  };
  return { load, hooks };
}

/** How long a saved online game waits for the host's chunk before the player starts without it, in ms. */
export const HOST_WAIT_MS = 10_000;

/**
 * Waits for the online host before the player starts a saved game that is online. A host that cannot be fetched
 * (offline: its chunk is not precached until ON-10) or does not come within {@link HOST_WAIT_MS} is not waited for: the
 * player starts with its own hooks, so the saved game reads as the plain team game with its points — as after "play on
 * with points by hand" (SPEC O8) — and `onMissing` says why, once.
 * @param slot - the online host's slot
 * @param onMissing - tells the host the game goes on without the room
 * @returns resolves when the player may start; never rejects
 */
export function waitForHost(slot: Pick<HostSlot, "load">, onMissing: () => void): Promise<void> {
  return new Promise((resolve) => {
    let isSettled = false;
    const settle = (isLoaded: boolean): void => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(timer);
      if (!isLoaded) onMissing();
      resolve();
    };
    const timer = setTimeout(() => { settle(false); }, HOST_WAIT_MS);
    slot.load().then(() => { settle(true); }, () => { settle(false); });
  });
}
