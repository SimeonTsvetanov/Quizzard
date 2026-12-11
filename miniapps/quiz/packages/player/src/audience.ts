// The audience's window (presenter mode): only the stage. It holds no game of its own — it asks the
// host's window for the quiz and the game, draws every state it is sent, and passes key presses back
// as moves for the host to make. It never draws a view with its controls, and it knows of an answer
// only what the game's reveal step says. A host that leaves (a reload) is waited for, never shown as live:
// the window says so and keeps asking, and the reloaded host takes it over (windows.ts, C-02 of 2026-12-11).
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { type Channel, type Transport, createChannel } from "./channel.ts";
import { createEnv } from "./env.ts";
import type { GameAction, GameState } from "./game/state.ts";
import { createCast } from "./hero-cast.ts";
import type { HeroesSource } from "./hero-types.ts";
import { type Lang, createTranslator } from "./i18n/translate.ts";
import { h } from "./render/h.ts";
import { icon } from "./render/icons.ts";
import { type Commands, listenKeys, shaped, toggleFullscreen } from "./ui/commands.ts";
import { type Stage, createStage, showsAllParts } from "./ui/stage.ts";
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
}

/** How often the window asks again while no host feeds it, and looks whether the host's window is still there. */
const HELLO_EVERY_MS = 500;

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

/**
 * Asks for the game while no host feeds the window (at the start, and after a host left), and looks whether the host's
 * window is still there; once it is gone for good, `gone` is called and the asking stops.
 * @returns how to stop
 */
function keepAsking(transport: Transport, channel: Channel, isFed: () => boolean, gone: () => void): () => void {
  channel.send({ kind: "hello" });
  const asking = window.setInterval(() => {
    if (transport.isGone?.() !== true) {
      if (!isFed()) channel.send({ kind: "hello" });
      return;
    }
    window.clearInterval(asking);
    gone();
  }, HELLO_EVERY_MS);
  return () => { window.clearInterval(asking); };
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
  /** The host left (C-02): no stale slide as if live — the notice, until a host sends the game again. */
  const wait = (text: string): void => {
    isFed = false;
    inits += 1; // media still being fetched for the host that left open nothing
    dropStage();
    markAudience(root, text, options.lang);
  };
  const open = (file: QuizFile, mediaUrl: ((id: string) => string | null) | undefined): void => {
    stage?.destroy();
    const env = createEnv({ file, dispatch: send, mediaUrl, homeUrl: options.homeUrl, cast });
    stage = createStage(env, { canEdit: false, isLive: true });
    place(root, stage, env, commands.toggleFullscreen);
    if (latest) stage.show(latest);
  };
  channel.on((message) => {
    // The host may switch the heroes on in the middle of a game: every state asks, want() loads only once.
    if ((message.kind === "init" || message.kind === "state") && message.state.heroes === true) cast.want();
    if (message.kind === "init") {
      isFed = true;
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
    if (message.kind === "bye") wait(waiting("audience.waiting"));
  });
  listenKeys(commands, controller.signal);
  const stopAsking = keepAsking(transport, channel, () => isFed, () => { wait(waiting("audience.closed")); });
  window.addEventListener("pagehide", () => { channel.close(); }, { signal: controller.signal });
  return {
    destroy() {
      if (controller.signal.aborted) return;
      controller.abort();
      stopAsking();
      channel.close();
      dropStage();
      root.replaceChildren();
    },
  };
}
