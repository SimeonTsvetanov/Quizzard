// The host player and its audience window (player.ts): presenting in a window and stopping, losing it, taking over one
// that asked for the game; and how the page's going (pagehide) and its Back reach a game.
import { type Channel, createChannel, forAudience } from "./channel.ts";
import { leaveByBack } from "./ui/leave.ts";
import { createPanel } from "./ui/panel.ts";
import type { AudienceLink } from "./player-types.ts";
import { type Session, draw, move, moveBar, save } from "./player-session.ts";

/** Closes the audience window this player presents in: the stage and its bar come back. */
export function stopPresenting(session: Session): void {
  const { presenter } = session;
  if (!presenter) return;
  session.presenter = null;
  presenter.off();
  presenter.channel.close();
  presenter.link.close();
  presenter.panel.destroy();
  // The one control bar goes back under the stage.
  moveBar(session, session.options.root, session.undo.element);
  presenter.panel.element.remove();
  // The clip was playing in the window that is gone: it rests until the host plays it here.
  move(session, { type: "media", command: "pause" });
  draw(session);
}

/** The audience window went away by itself (closed, or left the stage): the stage comes back and the host is told. */
export function lose(session: Session): void {
  stopPresenting(session);
  session.options.notify?.(session.t("host.lost"));
}

/**
 * Presents in an audience window: one just opened, or one this page opened before a reload, which asked for the game
 * (`found`: it is told the game at once, windows.ts).
 */
export function startPresenting(session: Session, found?: AudienceLink): void {
  const { options } = session;
  const link = found ?? options.openAudience?.() ?? null;
  if (link === null) {
    options.notify?.(session.t("menu.popupBlocked"));
    return;
  }
  // From here on the audience's window is the one that plays: a clip playing in this window stops.
  move(session, { type: "media", command: "pause" });
  attach(session, link, createChannel(link.transport), found !== undefined);
}

/**
 * Makes an open audience window this player's: the host panel takes the stage's place and the window gets the game.
 * @param tells - tell the window the game now (it asked already); else it is told when it says "hello"
 */
export function attach(session: Session, link: AudienceLink, channel: Channel, tells = false): void {
  const { options, env, commands } = session;
  const panel = createPanel(env, commands);
  const file = forAudience(options.file);
  const off = channel.on((message) => {
    if (message.kind === "hello") channel.send({ kind: "init", file, state: session.state });
    if (message.kind === "action") move(session, message.action);
    if (message.kind === "bye") lose(session);
  });
  options.root.append(panel.element);
  session.stage.rest(); // hidden behind the panel: its scene ends now, its end state shows when presenting ends
  session.presenter = { link, channel, panel, off };
  moveBar(session, panel.element, null); // the same bar, now under the host panel
  // A window handed on from the player before (a language change) is told the quiz again, in the new language.
  if (options.resume || tells) channel.send({ kind: "init", file, state: session.state });
}

/** A page that goes saves the game and tells the audience window (which then waits for the host). */
export function saveOnHide(session: Session, signal: AbortSignal): void {
  window.addEventListener("pagehide", () => {
    save(session);
    session.presenter?.channel.send({ kind: "bye" });
  }, { signal });
}

/** The page's Back in a game (`Player.back`): the menu or the scores close first, then a question, else it asks like ✕. */
export function back(session: Session): Promise<boolean> {
  const { options, env } = session;
  const closeOverlay = (): boolean => {
    if (session.overlay === null) return false;
    session.overlay.close();
    return true;
  };
  return leaveByBack({ root: options.root, env, getState: () => session.state }, closeOverlay, options.losesGameOnExit === true);
}
