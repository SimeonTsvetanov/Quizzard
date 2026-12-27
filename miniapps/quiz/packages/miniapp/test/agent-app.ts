// A mounted creator for the tests of the assistant's workspace and session (agent/): the real library over
// fake-indexeddb, the real translator, the same `change` as app/mount.ts — and plain records of what the workspace
// asked of the screen, the person and the shell. No DOM: the screen's keeper is a fake one too.
import { type Env, type MediaEntry, type Quiz, addQuestion, addRound, createQuiz, createRegistries, editQuestion, normalizeTiebreak, sequentialIds } from "@simeonts/quizzard-quiz-core";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import type { ScreenKeeper } from "../src/agent/screen.ts";
import type { Route } from "../src/app/routes.ts";
import type { App } from "../src/app/state.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import { type QuizStore, createQuizStore } from "../src/storage/store.ts";

/** What a fake creator recorded and how it answers. */
export interface FakeApp {
  readonly app: App;
  readonly store: QuizStore;
  readonly env: Env;
  /** Every toast, with the run of its action when it has one. */
  readonly toasts: { readonly message: string; readonly undo?: () => void }[];
  /** Every question the shell asked. */
  readonly asked: { readonly title: string; readonly text?: string; readonly confirm: string; readonly other?: { readonly label: string; run(): void }; readonly signal?: AbortSignal }[];
  /** What the person answers; yes at first. `"later"`: the question stays open until `decide` (or its signal) closes it. */
  answer: boolean | "later";
  /** Answers the question that is open (`answer` "later"). */
  decide(answer: boolean): void;
  /** The person's cursor is in a text field of the creator; no at first. */
  inField: boolean;
  /** How many times the screen was drawn again through the keeper. */
  redraws: number;
  /** Whether the app may show another screen; yes at first. */
  canMove: boolean;
  readonly keeper: ScreenKeeper;
  /** How many updates of the app are held off now. */
  held: number;
  /** Ends the creator. */
  close(): void;
}

/** A quiz of one round ("History") with two questions; `ids` name them. */
export function pubNight(env: Env, name = "Pub night"): Quiz {
  let quiz = addRound(createQuiz({ name, language: "en", now: "2026-12-23T09:00:00.000Z" }, env), "History", env);
  const round = quiz.rounds[0]?.id ?? "";
  for (const [prompt, text] of [["Which river flows through Paris?", "The Seine"], ["Who built the first pyramid?", "Imhotep"]] as const) {
    quiz = addQuestion(quiz, round, {}, env);
    const id = quiz.rounds[0]?.questions.at(-1)?.id ?? "";
    quiz = editQuestion(quiz, id, { prompt, answer: { type: "open", text } });
  }
  return quiz;
}

/** What the fake shell was asked. */
type Asked = FakeApp["asked"][number];

/** The shell's question, as the fake answers it: at once, or — `answer` "later" — when `decide` or its signal closes it (as Cancel does). */
function fakeConfirm(fake: Pick<FakeApp, "asked" | "answer">, options: Asked, opened: (resolve: (answer: boolean) => void) => void): Promise<boolean> {
  fake.asked.push(options);
  const { answer } = fake;
  if (answer !== "later") return Promise.resolve(answer);
  return new Promise<boolean>((resolve) => {
    opened(resolve);
    options.signal?.addEventListener("abort", () => { resolve(false); }, { once: true });
  });
}

/** Makes a fake creator on an empty library. */
export function fakeApp(): FakeApp {
  const env: Env = { ids: sequentialIds("a"), registries: createRegistries() };
  let tick = 0;
  const store = createQuizStore({ factory: new IDBFactory(), keyRange: IDBKeyRange, env, now: () => `2026-12-23T10:00:${String(tick++).padStart(2, "0")}.000Z` });
  const controller = new AbortController();
  const prefs = new Map<string, unknown>();
  let open: ((answer: boolean) => void) | null = null;
  const fake: Omit<FakeApp, "app" | "keeper"> = { store, env, toasts: [], asked: [], answer: true, decide: (answer) => { open?.(answer); }, inField: false, redraws: 0, canMove: true, held: 0, close: () => { controller.abort(); } };
  const keeper: ScreenKeeper = {
    redraw: () => { fake.redraws += 1; },
    isPlaying: () => app.route.screen === "play" || app.route.screen === "sample",
    canMove: () => fake.canMove && app.route.screen !== "play",
    isInField: () => fake.inField,
    isWaiting: false,
    onWaiting: () => () => undefined,
  };
  const shell = {
    toast: (message: string, options?: { action?: { run(): void } }) => { fake.toasts.push({ message, ...(options?.action ? { undo: () => { options.action?.run(); } } : {}) }); },
    confirm: (options: Asked) => fakeConfirm(fake, options, (resolve) => { open = resolve; }),
    setTitle: () => undefined,
    holdUpdates: () => {
      fake.held += 1;
      return () => { fake.held -= 1; };
    },
  };
  const show = async (route: Route): Promise<void> => {
    if (route.screen === "library") app.current = null;
    else if (app.current?.quiz.id !== route.quiz) {
      const loaded = await store.get(route.quiz);
      app.current = loaded.ok ? { quiz: loaded.quiz, media: loaded.media } : null;
    }
    app.route = app.current === null ? { screen: "library" } : route;
  };
  let shown: Promise<void> = Promise.resolve();
  let unsaved: { readonly quiz: Quiz; readonly media: readonly MediaEntry[] } | null = null;
  const library: Route = { screen: "library" };
  // because the workspace reads only these members; a whole App would need a DOM, a history and the screens
  const app = {
    signal: controller.signal, store, env, lang: "en", t: createTranslator("en"), route: library, library: null, current: null, isAgentOn: false, view: { workspace: null },
    // As the creator's saver: only what a change left waiting is written (a sample being played never is).
    saver: {
      flush: async () => {
        const job = unsaved;
        unsaved = null;
        if (job) await store.restore(job);
      },
    },
    media: { quizId: null as string | null, added: [] as string[], add(id: string) { this.added.push(id); } },
    context: { ...(typeof document === "undefined" ? {} : { slots: { headerActions: document.createElement("div"), headerTitle: document.createElement("div") } }), shell, storage: { prefs: { get: <T,>(key: string, fallback: T): T => (prefs.has(key) ? (prefs.get(key) as T) : fallback), set: (key: string, value: unknown) => { prefs.set(key, value); return true; }, remove: (key: string) => { prefs.delete(key); } }, notifySaved: () => undefined } },
    nav: { depth: () => 0 },
    go: (route: Route) => { shown = show(route); },
    shown: () => shown,
    change(next: Quiz, media?: readonly MediaEntry[]) {
      if (app.current === null || (next === app.current.quiz && media === undefined)) return false;
      app.current = { quiz: normalizeTiebreak(next, env.registries), media: media ?? app.current.media };
      unsaved = app.current;
      return true;
    },
  } as unknown as App;
  return Object.assign(fake, { app, keeper });
}

/** Opens a stored quiz on a screen of the fake creator. */
export async function openOn(fake: FakeApp, route: Exclude<Route, { readonly screen: "library" }>): Promise<void> {
  fake.app.go(route);
  await fake.app.shown();
}
