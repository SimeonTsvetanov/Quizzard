// The host's player: holds the game, makes its moves with the reducer, saves it after every move,
// draws it — as the stage with its control bar, or, once an audience window is open, as the host
// panel while the stage is sent to that window through a channel. The same code runs inside the
// creator ("Play") and in the exported page.
import { createEnv, withExtension } from "./env.ts";
import type { ExtensionFace, ExtensionHost, PlayerExtension } from "./extension.ts";
import { createGame } from "./game/create.ts";
import { EXTENSIBLE } from "./game/extensible.ts";
import { soloQuiz } from "./game/solo.ts";
import type { GameState } from "./game/state.ts";
import { needsTicks, step } from "./game/step.ts";
import { createTranslator, playerLang } from "./i18n/translate.ts";
import { h } from "./render/h.ts";
import { createBar } from "./ui/bar.ts";
import { releaseWords } from "./ui/bar-words.ts";
import { type Commands, listenKeys, shaped, toggleFullscreen } from "./ui/commands.ts";
import { fieldNoteVoice } from "./ui/field-note.ts";
import { guarded } from "./ui/guards.ts";
import { askToLeave } from "./ui/leave.ts";
import { menuContent } from "./ui/menu.ts";
import { createScoreboard } from "./ui/scoreboard.ts";
import { createStage, showsAllParts } from "./ui/stage.ts";
import { createMusic, songsOf } from "./ui/music.ts";
import { readBreakPlace } from "./ui/music-order.ts";
import { offerRestart } from "./ui/resume.ts";
import { createUndoStrip } from "./ui/undo.ts";
import { keepAwake } from "./ui/wake.ts";
import { wireHeroes } from "./ui/heroes-wiring.ts";
import type { InnerOptions, InnerPlayer } from "./player-types.ts";
import { firstGame, passesUpright } from "./player-solo.ts";
import { attach, back, lose, saveOnHide, startPresenting, stopPresenting } from "./player-presenter.ts";
import { type Session, adopt, draw, move, readSaved, save, toggleDialog } from "./player-session.ts";

export type * from "./player-types.ts";

/** How often the clock ticks while a timer runs. */
const TICK_MS = 200;

/** Builds a session: the game (a saved one continued), the stage, the bar and the commands they share. */
function createSession(options: InnerOptions): Session {
  const { root, file, onExit } = options;
  const t = createTranslator(playerLang(file.quiz.language));
  const undo = createUndoStrip(t("undo.action"));
  const commands: Commands = {
    // Moves that lose something ask first or offer Undo (ui/guards.ts); the audience's own reports go straight to `move`.
    // The host panel shows every part of a screen at once, like a wide stage.
    dispatch: (action) => { dispatch(shaped(action, passesUpright(session.state, session.solo, session.presenter !== null || showsAllParts(session.stage.element)))); },
    openMenu: () => {
      toggleDialog(session, "menu", t("menu.title"), (close) => ({ content: menuContent({ env, state: session.state, commands, isPresenting: session.presenter !== null, close }) }));
    },
    openScores: () => {
      toggleDialog(session, "scores", t("scores.title"), () => {
        const board = createScoreboard(env, session.state);
        return { content: [board.element], sync: board.sync };
      });
    },
    toggleFullscreen: () => { toggleFullscreen(root); },
    toggleAudience: () => { if (session.presenter) stopPresenting(session); else startPresenting(session); },
    exit: onExit ? () => { askToLeave({ root, env, getState: () => session.state }, onExit, options.losesGameOnExit === true); } : null,
    ...(EXTENSIBLE && options.extension?.face ? { extensionFace: faceOf(options.extension) } : {}),
  };
  const heroes = wireHeroes({ source: options.heroes, t, notify: options.notify, shown: () => session.presenter?.panel ?? session.stage, choice: options.heroesChoice });
  const created = createEnv({ file, dispatch: commands.dispatch, mediaUrl: options.mediaUrl, homeUrl: options.homeUrl, cast: heroes.cast, random: options.random, openDialog: (...dialog) => { toggleDialog(session, ...dialog); }, share: options.share });
  const env = EXTENSIBLE ? withExtension(created, options.extension) : created;
  const solo = soloQuiz(file.quiz, env.lang);
  const fresh = createGame(file, { teamName: (n) => t("teamName", { n }), random: options.heroes === undefined ? undefined : env.random, heroes: heroes.chosen() });
  const dispatch = guarded({ root, env, undo, getState: () => session.state, move: (action) => { move(session, action); }, replace: (state) => { adopt(session, state); } });
  const session: Session = {
    options, t, env, commands, undo,
    stage: createStage(env, { canEdit: true, isLive: true }),
    bar: createBar(t, commands),
    music: createMusic(options.mediaUrl, songsOf(file), { place: readBreakPlace(readSaved(options.storage)) }),
    heroes,
    solo,
    state: firstGame(fresh, () => readSaved(options.storage), solo, options),
    overlay: null,
    presenter: null,
    lastSave: performance.now(),
  };
  if (EXTENSIBLE && options.extension) session.extension = { step: options.extension.step ? options.extension.step(step) : step, listeners: new Set() };
  heroes.follow(session.state);
  return session;
}

/** The extension's face of the bar's main button, as the bar asks for it. */
function faceOf(extension: PlayerExtension): (state: GameState) => ExtensionFace | null {
  return (state) => extension.face?.(state) ?? null;
}

/**
 * Hands the extension its way into the running player (PlayerExtension.attach); its cleanup runs once `signal` aborts.
 * @param session - the running player, with its `extension` set (createSession)
 * @param extension - the player's extension
 * @param signal - aborted when the player stops (destroyed, or handed over to the player of another language)
 */
function attachExtension(session: Session, extension: PlayerExtension, signal: AbortSignal): void {
  const listeners = session.extension?.listeners;
  if (!extension.attach || !listeners) return;
  const host: ExtensionHost = {
    getState: () => session.state,
    adopt: (state) => { adopt(session, state); },
    dispatch: session.commands.dispatch,
    onChange: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  signal.addEventListener("abort", extension.attach(host), { once: true });
}

/** Marks the root as the host's player and puts the stage, the bar and the undo strip in it. */
function fill(session: Session): void {
  const { root } = session.options;
  root.classList.add("qp-player");
  root.setAttribute("data-role", "host");
  root.lang = session.env.lang;
  root.toggleAttribute("data-no-audience", !session.options.openAudience);
  root.replaceChildren(h("div", { class: "qp-stage-box" }, session.stage.element), session.bar.element, session.undo.element, fieldNoteVoice());
}

/**
 * Starts the host's player in an element.
 * @param options - the element, the quiz and the page's services
 */
export function startPlayer(options: InnerOptions): InnerPlayer {
  const { root } = options;
  const session = createSession(options);
  const controller = new AbortController();
  let lastTick = performance.now();
  fill(session);
  listenKeys(session.commands, controller.signal);
  keepAwake(controller.signal); // the screen does not dim or lock in the middle of a game
  const ticker = window.setInterval(() => {
    const now = performance.now();
    const ms = now - lastTick;
    lastTick = now;
    if (session.presenter?.link.isClosed() === true) lose(session);
    if (needsTicks(session.state)) move(session, { type: "tick", ms });
  }, TICK_MS);
  saveOnHide(session, controller.signal);
  draw(session);
  if (options.resume?.presenter) attach(session, options.resume.presenter.link, options.resume.presenter.channel);
  // The audience window of this page before a reload asks for the game: this player takes it over.
  options.findAudience?.((link) => { if (!session.presenter) startPresenting(session, link); }, controller.signal, options.file.quiz.id);
  if (options.resume) session.bar.element.querySelector<HTMLElement>('[data-control="menu"]')?.focus(); // the menu the language was picked in is gone
  else offerRestart({ state: session.state, saved: readSaved(options.storage), undo: session.undo, t: session.t, dispatch: session.commands.dispatch });
  // Last: the extension finds the game chosen and drawn; its cleanup runs as the player stops (`halt` aborts the signal).
  if (EXTENSIBLE && options.extension && session.extension) attachExtension(session, options.extension, controller.signal);
  /** Stops everything the player runs; what is on the page is left to the caller. */
  const halt = (): void => {
    save(session);
    controller.abort();
    window.clearInterval(ticker);
    session.overlay?.close();
    session.undo.clear();
    session.music.destroy();
    session.heroes.destroy();
    releaseWords(root); // the bar's buttons and the host panel's: nothing outside the player keeps the game
  };
  return {
    getState: () => session.state,
    dispatch: session.commands.dispatch,
    isPresenting: () => session.presenter !== null,
    present: () => { if (!session.presenter) startPresenting(session); },
    back: () => back(session),
    handOver() {
      halt();
      const { presenter } = session;
      session.presenter = null;
      presenter?.off();
      presenter?.panel.destroy();
      session.stage.destroy();
      root.replaceChildren(); // full screen and the root's own marks stay: the next player is about to fill it
      return { state: session.state, presenter: presenter ? { link: presenter.link, channel: presenter.channel } : null };
    },
    destroy() {
      if (controller.signal.aborted) return;
      halt();
      stopPresenting(session);
      session.stage.destroy();
      if (document.fullscreenElement === root) void document.exitFullscreen().catch(() => undefined);
      root.replaceChildren();
      root.classList.remove("qp-player");
      for (const name of ["data-role", "data-mode", "data-no-audience"]) root.removeAttribute(name);
    },
  };
}
