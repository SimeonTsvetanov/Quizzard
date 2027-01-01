// The audience's window (presenter mode): only the stage. It holds no game of its own — it asks the
// host's window for the quiz and the game, draws every state it is sent, and passes key presses back
// as moves for the host to make. It never draws a view with its controls, and it knows of an answer
// only what the game's reveal step says. A host that leaves (a reload) is waited for, never shown as live:
// the window says so and keeps asking, and the reloaded host takes it over (windows.ts, C-02 of 2026-12-11).
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { type Channel, type Transport, createChannel } from "./channel.ts";
import { createEnv, withExtension } from "./env.ts";
import type { PlayerExtension } from "./extension.ts";
import { EXTENSIBLE } from "./game/extensible.ts";
import type { GameAction, GameState } from "./game/state.ts";
import { createCast } from "./hero-cast.ts";
import type { HeroesSource } from "./hero-types.ts";
import { type Lang, createTranslator } from "./i18n/translate.ts";
import { h } from "./render/h.ts";
import { icon } from "./render/icons.ts";
import { type Commands, listenKeys, shaped, toggleFullscreen } from "./ui/commands.ts";
import { type Stage, createStage, showsAllParts } from "./ui/stage.ts";
import { keepAwake } from "./ui/wake.ts";
import type { PlayEnv } from "./views/context.ts";

/** Inputs of {@link createAudience}. */
export interface AudienceOptions {
  /** An empty element; the stage fills it. */
  readonly root: HTMLElement;
  /** Leads to the host's window. */
  readonly transport: Transport;
  /** The language of the "waiting" words, until the quiz arrives with its own. */
  readonly lang: Lang;
  /** Gives the address of a media file of the quiz, or `null`. */
  readonly mediaUrl?: (id: string) => string | null;
  /**
   * Called with the quiz once the host has sent it, before the stage is drawn — for a window that
   * only now learns which quiz it shows and has to fetch its media (the app's audience window reads
   * them from the browser's storage). What it resolves to replaces `mediaUrl`.
   */
  readonly prepare?: (file: QuizFile) => Promise<((id: string) => string | null) | undefined>;
  /** Where the logo on the stage leads (the exported page); left out = no link (inside the app). */
  readonly homeUrl?: string;
  /** The heroes, as for the host's player (`PlayerOptions.heroes`); loaded once the host's game has them on. */
  readonly heroes?: HeroesSource;
  /** The id of the quiz this window is for before any host sent one (the exported page's own); left out = any quiz. */
  readonly quiz?: string;
  /**
   * The host's extension (online ARCHITECTURE §2): only its `views` are used here — the audience's stage draws what the
   * host's draws (the lobby, who answered) and never carries the host's controls. Left out = the views as they are.
   */
  readonly extension?: PlayerExtension;
}

/** How often the window asks again while no host feeds it, and looks whether the host's window is still there. */
const HELLO_EVERY_MS = 500;
/** After this long without a host the window asks less and less often (code review 2026-12-12)… */
const EAGER_FOR_MS = 60_000;
/** …down to once in this long. */
const HELLO_AT_MOST_MS = 10_000;

/**
 * How long the window waits before it asks again: every half second for a minute without a host, then twice as long
 * each time, up to ten seconds.
 * @param unfedMs - how long no host has fed the window
 * @param last - the wait before this one
 */
export function nextHelloMs(unfedMs: number, last: number): number {
  return unfedMs < EAGER_FOR_MS ? HELLO_EVERY_MS : Math.min(HELLO_AT_MOST_MS, last * 2);
}

/** A notice in place of the stage: waiting for the host, or the host is gone. */
function notice(text: string): HTMLElement {
  return h("div", { class: "qp-notice", role: "status" }, h("p", {}, text));
}

/** Marks the root as the audience's player, showing a notice in the window's language until the host's game arrives. */
function markAudience(root: HTMLElement, text: string, lang: string): void {
  root.classList.add("qp-player");
  root.setAttribute("data-role", "audience");
  root.lang = lang;
  root.replaceChildren(notice(text));
}

/** Puts a stage in the root, with the window's own full-screen button. */
function place(root: HTMLElement, stage: Stage, env: PlayEnv, toggle: () => void): void {
  const full = h("button", { type: "button", class: "qp-corner-button", "aria-label": env.t("control.fullscreen"), title: env.t("control.fullscreen") }, icon("fullscreen", 22));
  full.addEventListener("click", toggle);
  root.lang = env.lang;
  root.replaceChildren(h("div", { class: "qp-stage-box" }, stage.element), full);
}

/** What {@link keepAsking} needs: the way to the host, and what the window knows of itself. */
interface Asking {
  readonly transport: Transport;
  readonly channel: Channel;
  /** Whether a host feeds the window now. */
  readonly isFed: () => boolean;
  /** The id of the quiz the window shows, if it knows one. */
  readonly quiz: () => string | undefined;
  /** The host's window is gone for good. */
  readonly gone: () => void;
}

/**
 * Asks for the game while no host feeds the window (at the start, and after a host left), and looks whether the host's
 * window is still there; once it is gone for good, `gone` is called and the asking stops. A host away for long is asked
 * less often ({@link nextHelloMs}); one that has just left is asked eagerly again (`again`).
 * @returns how to stop, and how to start asking eagerly again
 */
function keepAsking({ transport, channel, isFed, quiz, gone }: Asking): { stop(): void; again(): void } {
  const hello = (): void => { const id = quiz(); channel.send(id === undefined ? { kind: "hello" } : { kind: "hello", quiz: id }); };
  let unfedSince = performance.now();
  let wait = HELLO_EVERY_MS;
  let timer = 0;
  const tick = (): void => {
    if (transport.isGone?.() === true) {
      gone();
      return;
    }
    if (isFed()) unfedSince = performance.now();
    else hello();
    wait = isFed() ? HELLO_EVERY_MS : nextHelloMs(performance.now() - unfedSince, wait);
    timer = window.setTimeout(tick, wait);
  };
  const again = (): void => {
    window.clearTimeout(timer);
    unfedSince = performance.now();
    wait = HELLO_EVERY_MS;
    timer = window.setTimeout(tick, wait);
  };
  hello();
  again();
  return { stop: () => { window.clearTimeout(timer); }, again };
}

/** What the window does as long as it is open: its keys work, and its screen stays awake (the host's window may be covered, which lets go of its own lock). */
function attend(commands: Commands, signal: AbortSignal): void {
  listenKeys(commands, signal);
  keepAwake(signal);
}

/**
 * Starts the audience's stage in an element.
 * @param options - the element and the way to the host's window
 * @returns how to stop it
 */
export function createAudience(options: AudienceOptions): { destroy(): void } {
  const { root, transport } = options;
  const waiting = createTranslator(options.lang);
  const channel = createChannel(transport);
  const cast = createCast(options.heroes);
  const controller = new AbortController();
  let stage: Stage | null = null;
  // The heroes' code arrived: the screen on show is drawn again in its end state (never a scene); destroyed, the window stops listening.
  controller.signal.addEventListener("abort", cast.onReady(() => { stage?.redraw(); }));
  const dropStage = (): void => { stage?.destroy(); stage = null; };
  const send = (action: GameAction): void => { channel.send({ kind: "action", action: shaped(action, showsAllParts(stage?.element)) }); };
  // The audience window has the stage alone: no menu, no scores dialog.
  const commands: Commands = { dispatch: send, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => { toggleFullscreen(root); }, toggleAudience: () => undefined, exit: null };
  markAudience(root, waiting("audience.waiting"), options.lang);
  // The newest game the host sent; while the media of the quiz are being fetched it is only kept.
  let latest: GameState | null = null;
  let inits = 0;
  let isFed = false; // a host feeds this window: until one does, and again after it left (a reload), it asks for the game
  let quiz = options.quiz; // the quiz on show: a reloaded host of another quiz leaves this window alone (windows.ts)
  /** The host left (C-02): no stale slide as if live — the notice, until a host sends the game again. */
  const wait = (text: string): void => {
    isFed = false;
    inits += 1; // media still being fetched for the host that left open nothing
    dropStage();
    markAudience(root, text, options.lang);
  };
  const open = (file: QuizFile, mediaUrl: ((id: string) => string | null) | undefined): void => {
    stage?.destroy();
    const env = withExtension(createEnv({ file, dispatch: send, mediaUrl, homeUrl: options.homeUrl, cast }), EXTENSIBLE ? options.extension : undefined);
    stage = createStage(env, { canEdit: false, isLive: true });
    place(root, stage, env, commands.toggleFullscreen);
    if (latest) stage.show(latest);
  };
  channel.on((message) => {
    // The host may switch the heroes on in the middle of a game: every state asks, want() loads only once.
    if ((message.kind === "init" || message.kind === "state") && message.state.heroes === true) cast.want();
    if (message.kind === "init") {
      isFed = true;
      quiz = message.file.quiz.id;
      inits += 1;
      const mine = inits;
      latest = message.state;
      if (options.prepare) void options.prepare(message.file).catch(() => undefined).then((mediaUrl) => { if (mine === inits && !controller.signal.aborted) open(message.file, mediaUrl ?? options.mediaUrl); });
      else open(message.file, options.mediaUrl);
    }
    if (message.kind === "state") {
      latest = message.state;
      stage?.show(message.state);
    }
    // The host left: wait, and ask eagerly again (a reload is back in a moment).
    if (message.kind === "bye") { wait(waiting("audience.waiting")); asking.again(); }
  });
  attend(commands, controller.signal);
  const asking = keepAsking({ transport, channel, isFed: () => isFed, quiz: () => quiz, gone: () => { wait(waiting("audience.closed")); } });
  window.addEventListener("pagehide", () => { channel.close(); }, { signal: controller.signal });
  return {
    destroy() {
      if (controller.signal.aborted) return;
      controller.abort();
      asking.stop();
      channel.close();
      dropStage();
      root.replaceChildren();
    },
  };
}
