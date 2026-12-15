// The online host behind "Play online" (online ARCHITECTURE §2 "Cost"): `@simeonts/quizzard-quiz-online/host` is its own
// chunk, fetched by the first tap — or before the player starts, for a saved game that is online — and the player's hooks
// are passed on to it once it is there. Until then they are the player's own behaviour. Used by online-offer.ts.
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import type { OnlineExtension } from "@simeonts/quizzard-quiz-online/host";
import { type ExtensionHost, type PlayerExtension, type Step, soloQuiz } from "@simeonts/quizzard-quiz-player/kit";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { slideLabels } from "../format.ts";
import { isLang, quizWords } from "../i18n/translate.ts";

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

/** Loads the online host and the words of the right answers in the game's language, and builds the extension. */
async function loadHost(options: HostSource, rooms: string): Promise<OnlineExtension> {
  const { app, quiz } = options;
  const [module, words] = await Promise.all([import("@simeonts/quizzard-quiz-online/host"), quizWords(quiz.language, app.context.language.get())]);
  const lang = langOf(quiz);
  return module.onlineExtension({
    quiz: soloQuiz(quiz, lang),
    rooms,
    site: new URL(import.meta.env.BASE_URL, location.origin).href.replace(/\/$/, ""),
    lang,
    labels: slideLabels(words.words, words.lang),
    holdUpdates: updateHold(app.context),
  });
}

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
 */
export function hostSlot(options: HostSource, rooms: string): HostSlot {
  let loading: Promise<OnlineExtension> | null = null;
  let loaded: OnlineExtension | null = null;
  let inner: Step | null = null;
  let wrapped: Step | null = null;
  let host: ExtensionHost | null = null;
  let detach: (() => void) | null = null;
  const load = (): Promise<OnlineExtension> => {
    loading ??= loadHost(options, rooms).then((extension) => {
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
