// Whether this is the only open tab or window of the app (DECISIONS 2026-12-13, after the code review): an automatic
// update skips waiting, which hands every open tab to the new worker, so pwa-moment.ts asks first. Every tab answers on a
// BroadcastChannel from the start (pwa.ts); the channel closes on `pagehide` (back/forward cache) and opens again on
// `pageshow`, so a page kept in that cache is not counted.
import { app } from "./config.ts";

/** The channel every tab of the app listens on. */
export const TAB_CHANNEL_NAME = `${app.id}:v1:tabs`;
/** How long an ask waits for an answer: a live tab answers at once, within a few ms. */
export const TAB_ANSWER_WAIT_MS = 300;

/** The two messages: a tab asks who else is open, every other tab answers. */
type TabMessage = "ask" | "here";

let channel: BroadcastChannel | null = null;
/** The asks waiting for an answer. */
const listeners = new Set<() => void>();

/** Opens this tab's channel, if the browser has one and it is not open. */
function open(): void {
  if (channel !== null || typeof BroadcastChannel === "undefined") return;
  const opened = new BroadcastChannel(TAB_CHANNEL_NAME);
  opened.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.data === "ask") opened.postMessage("here" satisfies TabMessage);
    else if (event.data === "here") for (const heard of [...listeners]) heard();
  });
  channel = opened;
}

/** Closes this tab's channel: a page that is hidden away (back/forward cache) or gone answers no one. */
function close(): void {
  channel?.close();
  channel = null;
}

/** Makes this tab answer the others' asks while it is open. Call once, at the start. */
export function joinTabs(): void {
  open();
  window.addEventListener("pagehide", close);
  window.addEventListener("pageshow", open);
}

/**
 * Asks the app's other tabs and windows whether they are open.
 * @param waitMs - how long to wait for an answer
 * @returns true when none answered; false when one did, or when there is no channel (no BroadcastChannel in this
 *   browser): an unknown answer never allows an automatic update
 */
export function isOnlyTab(waitMs = TAB_ANSWER_WAIT_MS): Promise<boolean> {
  const asking = channel;
  if (asking === null) return Promise.resolve(false);
  return new Promise((resolve) => {
    const done = (isOnly: boolean): void => {
      listeners.delete(heard);
      clearTimeout(timer);
      resolve(isOnly);
    };
    const heard = (): void => { done(false); };
    const timer = setTimeout(() => { done(true); }, waitMs);
    listeners.add(heard);
    asking.postMessage("ask" satisfies TabMessage);
  });
}
