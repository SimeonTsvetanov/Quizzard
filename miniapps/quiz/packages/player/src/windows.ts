// The audience window as a browser window: opened by the host's page with `window.open`, talking
// over `postMessage` (channel.ts). Both the exported page and the creator use these helpers and
// differ only in the address they open. A host page that was reloaded holds no handle to the window
// it opened before; that window still knows its opener and keeps asking for the game, so the new page
// takes it over from its first "hello" (C-02 of the 2026-12-11 audit).
import { type Transport, peerOrigin, readMessage, windowTransport } from "./channel.ts";
import type { AudienceLink } from "./player.ts";

/** The name of the audience window: asking again reuses the one that is open. */
const WINDOW_NAME = "quizzard-audience";

/** The link to an audience window this page holds. */
function linkTo(opened: Window): AudienceLink {
  return {
    transport: windowTransport(window, () => opened, peerOrigin(location)),
    isClosed: () => opened.closed,
    close: () => { opened.close(); },
  };
}

/**
 * Opens the audience window.
 * @param url - the page it shows: this player again, in its audience role
 * @returns the link to it, or `null` when the browser blocked the window
 */
export function openAudienceWindow(url: string): AudienceLink | null {
  const opened = window.open(url, WINDOW_NAME, "popup,width=1280,height=720");
  return opened === null ? null : linkTo(opened);
}

/**
 * Listens for an audience window this tab opened before it was reloaded: one that says "hello", whose opener is this
 * window (`opener` may be read across origins; a window another page opened never matches) and that shows this quiz or
 * none yet. A window of another quiz (another exported file opened in this tab, another quiz played after a reload) is
 * left alone: its pictures and its language are that quiz's.
 * @param found - called with the link to it, each time one asks
 * @param signal - stops listening
 * @param quiz - the id of the quiz this page plays
 */
export function findAudienceWindow(found: (link: AudienceLink) => void, signal: AbortSignal, quiz: string): void {
  const origin = peerOrigin(location);
  window.addEventListener("message", (event) => {
    const source = event.source as Window | null;
    const message = readMessage(event.data);
    if (source === null || (origin !== "*" && event.origin !== origin) || message?.kind !== "hello") return;
    if (source.opener === window && (message.quiz === undefined || message.quiz === quiz)) found(linkTo(source));
  }, { signal });
}

/**
 * The way from an audience window to the window that opened it; it also hears that window leave (a reload).
 * @returns the transport, or `null` when this window was not opened by a player
 */
export function openerTransport(): Transport | null {
  const opener = window.opener as Window | null;
  if (opener === null) return null;
  return windowTransport(window, () => opener, peerOrigin(location), true);
}
