// A running host player's state and the moves every part of it makes: save, draw, adopt a game, make a move, open a
// dialog, move the control bar (player.ts builds it; player-presenter.ts hands it to an audience window and back).
import type { Channel } from "./channel.ts";
import type { ChangeListener, Step } from "./extension.ts";
import { EXTENSIBLE } from "./game/extensible.ts";
import { screenKinds } from "./game/kinds.ts";
import { toSaved } from "./game/save.ts";
import type { SoloQuiz } from "./game/solo.ts";
import type { GameAction, GameState } from "./game/state.ts";
import { step } from "./game/step.ts";
import type { Translate } from "./i18n/translate.ts";
import type { Bar } from "./ui/bar.ts";
import type { Commands } from "./ui/commands.ts";
import { type Overlay, openDialog } from "./ui/dialog.ts";
import type { Panel } from "./ui/panel.ts";
import type { Stage } from "./ui/stage.ts";
import type { Music } from "./ui/music.ts";
import { playTimeUp, ranOut } from "./ui/sound.ts";
import type { UndoStrip } from "./ui/undo.ts";
import type { HeroesWiring } from "./ui/heroes-wiring.ts";
import type { DialogContent, PlayEnv } from "./views/context.ts";
import type { AudienceLink, GameStorage, InnerOptions } from "./player-types.ts";
import { isSavedAtOnce } from "./player-solo.ts";

/** A running timer is saved this often, so a reload loses at most this much of it. */
const SAVE_EVERY_MS = 1000;

/** An open audience window with its channel and the panel that replaced the stage. */
export interface Presenter {
  readonly link: AudienceLink;
  readonly channel: Channel;
  readonly panel: Panel;
  /** Stops listening to the audience's window. */
  readonly off: () => void;
}

/** The session's side of its extension (online ARCHITECTURE §2): the reducer the moves run, and who hears of each game. */
export interface SessionExtension {
  /** `step` as the extension wrapped it. */
  readonly step: Step;
  /** Told after every game adopted ({@link adopt}). */
  readonly listeners: Set<ChangeListener>;
}

/** One running player: its fixed parts (`heroes` asks for them when the game has them on; views reach them through `env.cast`) and what changes while it runs. */
export interface Session {
  readonly options: InnerOptions;
  readonly t: Translate;
  readonly env: PlayEnv;
  readonly stage: Stage;
  readonly bar: Bar;
  readonly commands: Commands;
  readonly undo: UndoStrip;
  readonly music: Music;
  readonly heroes: HeroesWiring;
  /** The quiz as the solo moves read it, in this player's language. */
  readonly solo: SoloQuiz;
  state: GameState;
  overlay: Overlay | null;
  presenter: Presenter | null;
  /** When the game was last written to storage (`performance.now()`). */
  lastSave: number;
  /** Set right after the session is built when the player has an extension; left out = none. */
  extension?: SessionExtension;
}

/** The game the page kept, or `null` where there is none or the storage cannot be read. */
export function readSaved(storage: GameStorage | undefined): unknown {
  try {
    return storage?.load() ?? null;
  } catch {
    return null;
  }
}

/** Writes the game to the page's storage now. */
export function save(session: Session): void {
  session.lastSave = performance.now();
  try {
    // Where the breaks' music stopped rides along (`music`), so the next break goes on from there after a reload too.
    const place = session.music.breakPlace();
    // The extension's part rides along after the player's own fields (PlayerExtension.saved).
    session.options.storage?.save({ ...toSaved(session.state), ...(place ? { music: place } : {}), ...(EXTENSIBLE ? savedPart(session) : {}) });
  } catch {
    // No storage here (a page opened from a file, private browsing): the game still plays.
  }
}

/**
 * The extension's part of the saved game (PlayerExtension.saved); nothing without one, and nothing when it fails — the
 * player's own fields are saved all the same, so a broken extension never costs the game a reload can bring back.
 */
function savedPart(session: Session): Readonly<Record<string, unknown>> {
  try {
    return session.options.extension?.saved?.write(session.state) ?? {};
  } catch {
    return {};
  }
}

/** Draws the game where it is shown: the stage, or the host panel while an audience window is open. */
export function draw(session: Session): void {
  const { options, presenter, state } = session;
  options.root.setAttribute("data-mode", presenter ? "panel" : "stage");
  if (presenter) presenter.panel.update(state); else session.stage.show(state);
  session.bar.update(state, presenter !== null);
  session.music.update(state);
  session.overlay?.sync?.(state);
}

/**
 * Makes `state` the game: storage (when `isSaved`), the audience window, the heroes (asked for, the device's choice
 * kept) and the screen follow, then the extension's listeners are told. For a move, and for a whole game put back (Undo
 * of "Start the game again").
 */
export function adopt(session: Session, state: GameState, isSaved = true): void {
  const before = EXTENSIBLE ? session.state : null;
  session.state = state;
  if (isSaved) save(session);
  session.presenter?.channel.send({ kind: "state", state });
  session.heroes.follow(state);
  draw(session);
  if (EXTENSIBLE && before && session.extension) tellChange(session.extension.listeners, state, before);
}

/** Tells every listener of a change; a listener added or removed meanwhile is not told this one. */
function tellChange(listeners: ReadonlySet<ChangeListener>, now: GameState, before: GameState): void {
  for (const listener of [...listeners]) listener(now, before);
}

/** Makes a move: the reducer, then {@link adopt}; a tick on the same screen is saved only now and then. */
export function move(session: Session, action: GameAction): void {
  const before = session.state;
  const next = EXTENSIBLE && session.extension ? session.extension.step(before, action, screenKinds, session.solo) : step(before, action, screenKinds, session.solo);
  if (next === before) return;
  if (next.sound === true && next.mute !== true && ranOut(before, next)) playTimeUp();
  adopt(session, next, isSavedAtOnce(before, next, action) || performance.now() - session.lastSave >= SAVE_EVERY_MS);
  if (next.lang !== before.lang && next.lang !== undefined) session.options.onLang?.(next.lang);
}

/** Opens a dialog — or, when that same dialog is open, closes it (its key pressed again). */
export function toggleDialog(session: Session, name: string, title: string, build: (close: () => void) => DialogContent): void {
  const isSame = session.overlay?.name === name;
  session.overlay?.close();
  if (isSame) return;
  const built = build(() => session.overlay?.close());
  session.overlay = openDialog({ root: session.options.root, name, title, t: session.t, ...built, onClose: () => { session.overlay = null; } });
}

/** Moves the control bar to another place of the player; the button that had the focus keeps it (a moved element loses it). */
export function moveBar(session: Session, parent: HTMLElement, before: HTMLElement | null): void {
  const focused = document.activeElement;
  parent.insertBefore(session.bar.element, before);
  draw(session); // the layout of the mode the bar is now part of: a button in a hidden bar cannot take the focus
  if (focused instanceof HTMLElement && session.bar.element.contains(focused)) focused.focus();
}
