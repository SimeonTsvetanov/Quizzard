// Mounts the quiz creator: builds the state of one mount, shows the screen the history entry names,
// follows Back/Forward, saves a moment after every change (and at once when the page goes away) and
// shows the "Saved" tick in the host's header. Screens are looked up by the route, never switched on.
import { type Quiz, defaultEnv, findQuestion, findRound, normalizeTiebreak } from "@simeonts/quizzard-quiz-core";
import type { MiniAppContext, Unmount } from "../contract.ts";
import { h } from "../dom/h.ts";
import { createTranslator, loadLanguage } from "../i18n/translate.ts";
import { createMediaUrls } from "../media/urls.ts";
import { meta } from "../meta.ts";
import type * as Deck from "../screens/deck.ts";
import { libraryScreen } from "../screens/library.ts";
import { freeName, loadLibrary } from "./library-load.ts";
import { keepUnsaved, restoreUnsaved } from "../storage/rescue.ts";
import { createSaver } from "../storage/saver.ts";
import { AGENT_REMOTE_KEY, AGENT_UNDOS_KEY, agentSwitch } from "../storage/agent-switch.ts";
import { takeGame } from "../storage/game.ts";
import { createQuizStore } from "../storage/store.ts";
import { createUiRegistries } from "../ui-registry.ts";
import { openQuiz } from "./open-quiz.ts";
import { AUDIENCE_PARAM, LIBRARY, SHARED_PARAM, TOPIC_PARAM, createNavigator, readWindowBase, type Route } from "./routes.ts";
import { openWithTopic, takeShared } from "../screens/ai-door.ts";
import { createSavedTick } from "./saved-tick.ts";
import { ENTRY_ONLY_KEYS, readKeptExported, readKeptFound, readKeptQuery } from "./entry-keep.ts";
import { type Shows, createMoves } from "./moves.ts";
import { holdWhileMustRead } from "./must-read.ts";
import { takeOnce } from "./launch-once.ts";
import { notePlayable } from "./first-playable.ts";
import { isDeskRoute } from "./room.ts";
import type { App } from "./state.ts";

let deckModule: Promise<typeof Deck> | null = null;

/**
 * Loads the screens of a quiz (screens/deck.ts) once and gives them to the mounted creator. The
 * library asks for them as soon as it is drawn, so opening a quiz rarely waits.
 * @returns `false` when they could not be loaded (offline before the app was ever cached)
 */
async function loadDeck(app: App): Promise<boolean> {
  if (app.screens !== null) return true;
  deckModule ??= import("../screens/deck.ts");
  try {
    const deck = await deckModule;
    app.ui = deck.UI;
    app.screens = deck.SCREENS;
    return true;
  } catch {
    deckModule = null; // the next try asks the network again
    return false;
  }
}

/**
 * The route a quiz can really show: a round or question that is gone (deleted, then Forward) leads to the quiz.
 * @param route - the route asked for
 * @param quiz - the quiz it names
 */
export function settle(route: Route, quiz: Quiz): Route {
  if (route.screen === "round" && !findRound(quiz, route.round)) return { screen: "quiz", quiz: quiz.id };
  if ((route.screen === "editor" || route.screen === "preview") && !findQuestion(quiz, route.question)) return { screen: "quiz", quiz: quiz.id };
  return route;
}

/**
 * Where the focus returns after a move back up: the card that opened the screen just left
 * (PLAN §1.3: "focus returns to the card after the editor closes"); `null` = the screen's title.
 * @param from - the screen left
 * @param to - the screen shown now
 */
export function returnFocus(from: Route, to: Route): string | null {
  if (to.screen === "library" && from.screen === "sample") return "[data-samples]";
  if (to.screen === "library" && from.screen !== "library") return `[data-focus="quiz:${from.quiz}"]`;
  if ((to.screen === "round" || to.screen === "quiz") && (from.screen === "editor" || from.screen === "preview")) return `[data-focus="question:${from.question}"]`;
  if (to.screen === "quiz" && from.screen === "round") return `[data-focus="round:${from.round}"]`;
  if (from.screen === "play" && to.screen !== "library") return '[data-focus="play"]';
  return null;
}

/**
 * Puts the focus on the title of the screen on show — the first one a person can see: on a phone the
 * quiz's own title is hidden while one of its rounds is open, and a hidden element cannot take the focus.
 */
function focusTitle(app: App): void {
  const titles = [...app.host.querySelectorAll<HTMLElement>("[data-screen-title]")];
  (titles.find((title) => title.getClientRects().length > 0) ?? titles[0])?.focus();
}

/**
 * Steps back over the entries of a "New quiz" window that is not open (the page was reloaded while it was): they show
 * the library again, so a Back that lands on one would seem to do nothing.
 * @returns whether a step back was started (its traversal shows the library)
 */
function skipWindowEntries(app: App): boolean {
  const base = readWindowBase(history.state);
  if (base === null || app.view.holdTraverse !== null) return false;
  app.nav.back(Math.max(1, app.nav.depth() - base));
  return true;
}

/** Stops what the screen on show started, before another one replaces it. */
function leave(app: App): void {
  const { cleanup } = app.view;
  app.view.cleanup = null;
  app.view.workspace = null;
  app.view.holdTraverse = null;
  cleanup?.();
}

/** The first element a selector finds in the creator's own places: its screen, then what it shows in the host's header. */
function findOwn(app: App, selector: string): HTMLElement | null {
  const { headerActions, headerTitle } = app.context.slots;
  const places = app.view.workspace === null ? [app.host] : [app.host, headerActions, headerTitle];
  for (const place of places) {
    const found = place?.querySelector<HTMLElement>(selector);
    if (found) return found;
  }
  return null;
}

/** Whether the focus is somewhere in the creator's own places. */
function hasFocus(app: App): boolean {
  const { headerActions, headerTitle } = app.context.slots;
  const at = document.activeElement;
  return app.host.contains(at) || (app.view.workspace !== null && (headerActions.contains(at) || headerTitle?.contains(at) === true));
}

function draw(app: App, focus?: string): void {
  if (app.view.workspace?.redraw(focus) === true) return;
  leave(app);
  const quiz = app.current?.quiz;
  const screen = app.route.screen === "library" || !quiz || !app.screens ? libraryScreen(app) : app.screens[app.route.screen](app, quiz);
  screen.toggleAttribute("data-entering", app.view.isEntering);
  app.view.isEntering = false;
  app.host.replaceChildren(screen);
  if (focus === undefined) return;
  const target = findOwn(app, focus);
  target?.focus();
  if (app.view.selectNext && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) target.select();
  app.view.selectNext = false;
}

/** Opens a sample quiz for its Play screen; its code comes with the samples (screens/samples.ts, lazy). */
async function openSampleLazily(app: App, id: string): Promise<boolean> {
  return import("../screens/samples.ts").then(({ openSample }) => openSample(app, id)).catch(() => false);
}

/** Shows a route: loads what it needs, draws it and puts the focus where a person expects it. */
async function show(app: App, shows: Shows, route: Route, focus: string | null | undefined): Promise<void> {
  shows.count += 1;
  const mine = shows.count;
  const isStale = (): boolean => app.signal.aborted || mine !== shows.count;
  let target = route;
  if (route.screen !== "library") {
    const opening = route.screen === "sample" ? openSampleLazily(app, route.quiz) : openQuiz(app, route.quiz);
    const [isOpen, isLoaded] = await Promise.all([opening, loadDeck(app)]);
    if (isStale()) return;
    if (!isOpen || !isLoaded) {
      app.context.shell.toast(app.t(isOpen ? "quiz.notLoaded" : "quiz.gone"), isOpen ? { tone: "error" } : {});
      app.nav.replace(LIBRARY);
      target = LIBRARY;
    } else if (app.current) {
      target = settle(route, app.current.quiz);
      if (target !== route) app.nav.replace(target);
    }
  }
  app.route = target;
  // The guided start's hand-over holds the quiz's other tips back for this visit of its page only (screens/quiz.ts).
  if (target.screen !== "quiz" && target.screen !== "round") app.view.handOver = null;
  app.view.isEntering = true;
  app.context.shell.setTitle(target.screen === "library" || !app.current || app.current.quiz.name.trim() === "" ? null : app.current.quiz.name);
  const wanted = focus === undefined ? undefined : (focus ?? "[data-screen-title]");
  if (target.screen !== "library") {
    draw(app, wanted);
    if (wanted !== undefined && !hasFocus(app)) focusTitle(app);
    return;
  }
  await app.saver.flush(); // the list must show the last change
  if (isStale()) return;
  app.current = null;
  app.view.adjusted = null; // said on the quiz it was for, until the person leaves it
  app.media.release();
  await loadLibrary(app, wanted);
  void loadDeck(app); // while the library is read: a quiz then opens without a wait
  if (wanted !== undefined && !isStale() && !app.host.contains(document.activeElement)) focusTitle(app);
}

/**
 * A Back or Forward that stays in the tool: what holds it takes it (a game, the "New quiz" window), else its screen shows
 * with the searches its entry kept — only its own (entry-keep.ts), so a search cleared in that entry stays cleared.
 */
function traversed(app: App, shows: Shows, route: Route, isHistory: boolean): void {
  if (isHistory && (app.view.holdTraverse?.() === true || skipWindowEntries(app))) return;
  const { workspace } = app.view;
  // Back in the workspace leaves for the library: the entries under it are steps of a narrower window, which show nothing else here.
  if (isHistory && workspace !== null && app.nav.depth() < workspace.depth && isDeskRoute(route) && app.route.screen !== "library" && route.quiz === app.route.quiz) {
    app.nav.back(app.nav.depth());
    return;
  }
  app.view.query = readKeptQuery(history.state);
  app.view.found = readKeptFound(history.state);
  shows.last = show(app, shows, route, returnFocus(app.route, route));
}

/** Builds the state of one mount; its moves are filled in by {@link mountQuiz}. */
function createApp(element: HTMLElement, context: MiniAppContext, signal: AbortSignal, shows: Shows): App {
  const lang = context.language.get();
  const store = createQuizStore();
  const tick = createSavedTick(context.slots.headerActions, createTranslator(lang));
  let hasToldShell = false;
  const saver = createSaver({
    store,
    onState: (state) => {
      tick.show(state);
      if (state === "saved") keepUnsaved(context.storage.prefs, null);
      if (state === "error") context.shell.toast(app.t("notSaved"), { tone: "error" });
      if (state !== "saved" || hasToldShell) return;
      hasToldShell = true;
      context.storage.notifySaved(); // the shell asks the browser once to keep this site's data
    },
  });
  const app: App = {
    host: element, context, signal, store, saver, media: createMediaUrls(), env: defaultEnv, ui: createUiRegistries(), screens: null, lang, t: createTranslator(lang),
    nav: createNavigator({ hash: `#/${meta.id}`, signal, onTraverse: (route, isHistory) => { traversed(app, shows, route, isHistory); }, entryOnly: ENTRY_ONLY_KEYS }),
    view: { lastRound: null, isSettingsOpen: false, showsQuestions: false, query: readKeptQuery(history.state), renaming: null, isLiveOpen: false, isRevealed: false, drafts: new Map(), isEntering: false, cleanup: null, holdTraverse: null, exported: readKeptExported(history.state), swept: new Set(), isMoreOpen: false, stickyFor: null, stickyPart: "answer", startedLike: null, found: readKeptFound(history.state), adjusted: null, guided: null, handOver: null, selectNext: false, hasAskedToKeep: false, packRun: null, isPackFocus: false, workspace: null, isLeavingDesk: false, hidesOutline: false },
    route: LIBRARY, library: null, current: null, agent: null,
    draw: (focus) => { draw(app, focus); },
    go: (route, mode, focus) => { moves.go(route, mode, focus); },
    open: (route, mode, focus) => { moves.open(route, mode, focus); },
    async shown() {
      // A show started meanwhile (Back, another go) is waited for too: the screen in place is the newest.
      let waited: Promise<void> | undefined;
      while (waited !== shows.last) {
        waited = shows.last;
        await waited.catch(() => undefined);
      }
    },
    change(next, media) {
      if (app.current === null || (next === app.current.quiz && media === undefined)) return false;
      // The tiebreak stays single and last after every edit (an Undo, a pasted round): the same quiz when it is (core).
      const quiz = normalizeTiebreak(next, app.env.registries);
      notePlayable(app, app.current.quiz, quiz);
      app.current = { quiz, media: media ?? app.current.media };
      saver.soon(quiz, app.current.media);
      return true;
    },
  };
  // Built once the app exists; `go` and `open` above run only later, from a screen.
  const moves = createMoves({ app, shows, showRoute: (route, focus) => show(app, shows, route, focus) });
  holdWhileMustRead(app);
  context.language.subscribe((next) => {
    void loadLanguage(next).then(() => {
      if (signal.aborted || context.language.get() !== next) return;
      app.lang = next;
      app.t = createTranslator(next);
      tick.translate(app.t);
      // The player speaks the quiz's own language: a game in progress is not restarted for the app's.
      if (app.route.screen !== "play" && app.route.screen !== "sample") draw(app);
    });
  });
  signal.addEventListener("abort", () => {
    leave(app);
    tick.remove();
    app.media.release();
  });
  return app;
}

/**
 * Mounts the quiz creator into `element`.
 * @param element - an empty element of the host
 * @param context - the host's services; quizzes live in the mini-app's own IndexedDB database
 * @returns the unmount: writes a pending save, closes the database, removes every listener and empties `element`
 */
export function mountQuiz(element: HTMLElement, context: MiniAppContext): Unmount | Promise<Unmount> {
  // Opened by a playing quiz as its audience window: the stage alone (play/audience.ts).
  if (context.query.has(AUDIENCE_PARAM) && window.opener !== null) {
    return import("../play/audience.ts").then(({ mountAudience }) => mountAudience(element, context) ?? mountCreator(element, context));
  }
  // The language on show is ready before the first screen is drawn.
  return loadLanguage(context.language.get()).then(() => mountCreator(element, context));
}

/**
 * Fetches the code of "Connect an assistant" and turns it on. The service worker does not keep that code (fence 2),
 * so without a network it cannot come: the library then says so in the place of the menu's line — everything else
 * works as ever (SPEC R9) — and the code is asked for again when the network is back.
 */
function connectAssistant(app: App): void {
  void import("../agent/agent.ts").then(({ connectAgent }) => {
    app.agent = null;
    connectAgent(app, { freeName, takeGame });
  }, () => {
    if (app.signal.aborted) return;
    app.agent = { entry: () => h("p", { class: "quiz-hint", "data-agent-offline": "" }, app.t("library.agentOffline")) };
    if (app.route.screen === "library") draw(app);
    window.addEventListener("online", () => { connectAssistant(app); }, { once: true, signal: app.signal });
  });
}

/** Mounts the creator itself: the library and the screens of a quiz. */
function mountCreator(element: HTMLElement, context: MiniAppContext): Unmount {
  const controller = new AbortController();
  const { signal } = controller;
  const shows: Shows = { count: 0, last: Promise.resolve() };
  const app = createApp(element, context, signal, shows);
  const { prefs } = context.storage;
  // The last typing survives closing the tab or switching apps: kept at once where a closing page
  // cannot lose it (storage/rescue.ts), and written to the library if the page lives long enough.
  const flush = (): void => {
    const unsaved = app.saver.unsaved();
    if (unsaved !== null) keepUnsaved(prefs, unsaved);
    void app.saver.flush();
  };
  window.addEventListener("pagehide", flush, { signal });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); }, { signal });
  skipWindowEntries(app);
  // "Connect an assistant" (docs/agents/PLAN.md fence 2): a beta behind a switch; its code is fetched only while that is on.
  if (agentSwitch(prefs)) connectAssistant(app);
  else {
    // The switch is off on a device whose door for Claude and others was on: its sign-in is ended at the relay (agent/remote.ts).
    if (prefs.get<unknown>(AGENT_REMOTE_KEY, null) !== null) void import("../agent/agent.ts").then((agent) => agent.forgetRemoteDoor(prefs), () => undefined);
    // …or that still keeps a change an assistant made: the ones whose week is over go (agent/agent-kept.ts, in the assistant's chunk).
    if (prefs.get<unknown>(AGENT_UNDOS_KEY, null) !== null) void import("../agent/agent.ts").then((kept) => kept.purgeUndos(app), () => undefined);
  }
  draw(app); // the library's frame at once; its lines follow from storage
  void restoreUnsaved(prefs, app.store, app.env.registries).catch(() => undefined).then(() => { shows.last = show(app, shows, app.nav.route(), undefined); return shows.last; }).then(() => {
    // Opened by the system's share sheet (an installed app on Android): the shared text goes to "Make a quiz with AI";
    // opened by a topic idea on Home: "Make a quiz with AI" opens with that topic — once per history entry (launch-once.ts).
    if (context.query.has(SHARED_PARAM)) void takeShared(app);
    else if (context.query.has(TOPIC_PARAM) && takeOnce(TOPIC_PARAM)) void openWithTopic(app, context.query.get(TOPIC_PARAM) ?? "");
  });
  return () => {
    if (signal.aborted) return;
    controller.abort();
    // The shell may be about to clear the area: the pending write lands first, then the database is let go.
    void app.saver.flush().finally(() => { app.store.close(); });
    element.replaceChildren();
  };
}
