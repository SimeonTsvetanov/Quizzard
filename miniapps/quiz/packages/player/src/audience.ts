// The audience's window (presenter mode): only the stage. It holds no game of its own — it asks the
// host's window for the quiz and the game, draws every state it is sent, and passes key presses back
// as moves for the host to make. It never draws a view with its controls, and it knows of an answer
// only what the game's reveal step says.
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { type Transport, createChannel } from "./channel.ts";
import { createEnv } from "./env.ts";
import type { GameAction, GameState } from "./game/state.ts";
import { createCast } from "./hero-cast.ts";
import type { HeroesSource } from "./hero-types.ts";
import { type Lang, createTranslator } from "./i18n/translate.ts";
import { h } from "./render/h.ts";
import { icon } from "./render/icons.ts";
import { type Commands, listenKeys, shaped, toggleFullscreen } from "./ui/commands.ts";
import { type Stage, createStage, showsAllParts } from "./ui/stage.ts";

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

/** How often the window asks again while the host has not answered. */
const HELLO_EVERY_MS = 500;

/** A notice in place of the stage: waiting for the host, or the host is gone. */
function notice(text: string): HTMLElement {
  return h("div", { class: "qp-notice", role: "status" }, h("p", {}, text));
}

/** Marks the root as the audience's player, showing the notice until the host's game arrives. */
function markAudience(root: HTMLElement, waiting: string): void {
  root.classList.add("qp-player");
  root.setAttribute("data-role", "audience");
  root.replaceChildren(notice(waiting));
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
  // The heroes' code arrived: the screen on show is drawn again in its end state (never a scene). Destroyed, the
  // window stops listening: heroes still on their way draw no view (nor its timers) on a destroyed stage.
  controller.signal.addEventListener("abort", cast.onReady(() => { stage?.redraw(); }));
  const dropStage = (): void => { stage?.destroy(); stage = null; };
  const send = (action: GameAction): void => { channel.send({ kind: "action", action: shaped(action, showsAllParts(stage?.element)) }); };
  // The audience window has the stage alone: no menu, no scores dialog.
  const commands: Commands = { dispatch: send, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => { toggleFullscreen(root); }, toggleAudience: () => undefined, exit: null };
  markAudience(root, waiting("audience.waiting"));
  // The newest game the host sent; while the media of the quiz are being fetched it is only kept.
  let latest: GameState | null = null;
  let inits = 0;
  const open = (file: QuizFile, mediaUrl: ((id: string) => string | null) | undefined): void => {
    stage?.destroy();
    const env = createEnv({ file, dispatch: send, mediaUrl, homeUrl: options.homeUrl, cast });
    stage = createStage(env, { canEdit: false, isLive: true });
    const full = h("button", { type: "button", class: "qp-corner-button", "aria-label": env.t("control.fullscreen"), title: env.t("control.fullscreen") }, icon("fullscreen", 22));
    full.addEventListener("click", commands.toggleFullscreen);
    root.lang = env.lang;
    root.replaceChildren(h("div", { class: "qp-stage-box" }, stage.element), full);
    if (latest) stage.show(latest);
  };
  channel.on((message) => {
    // The host may switch the heroes on in the middle of a game: every state asks, want() loads only once.
    if ((message.kind === "init" || message.kind === "state") && message.state.heroes !== false) cast.want();
    if (message.kind === "init") {
      inits += 1;
      const mine = inits;
      latest = message.state;
      if (!options.prepare) {
        open(message.file, options.mediaUrl);
        return;
      }
      void options.prepare(message.file).catch(() => undefined).then((mediaUrl) => { if (mine === inits && !controller.signal.aborted) open(message.file, mediaUrl ?? options.mediaUrl); });
    }
    if (message.kind === "state") {
      latest = message.state;
      stage?.show(message.state);
    }
    if (message.kind === "bye") {
      dropStage();
      root.replaceChildren(notice(waiting("audience.closed")));
    }
  });
  listenKeys(commands, controller.signal);
  channel.send({ kind: "hello" });
  const asking = window.setInterval(() => { if (stage === null && inits === 0) channel.send({ kind: "hello" }); }, HELLO_EVERY_MS);
  window.addEventListener("pagehide", () => { channel.close(); }, { signal: controller.signal });
  return {
    destroy() {
      if (controller.signal.aborted) return;
      controller.abort();
      window.clearInterval(asking);
      channel.close();
      dropStage();
      root.replaceChildren();
    },
  };
}
