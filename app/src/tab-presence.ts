// Whether another open tab or window of the app could be hurt by an update (DECISIONS 2026-12-13, 2026-12-14): an
// automatic update skips waiting, which hands every open tab to the new worker, so pwa-moment.ts asks first. Every tab
// answers on a BroadcastChannel from the start (pwa.ts) — unless it can be handed over (hidden, nothing open: its own
// rule reloads it at once). A frozen page runs nothing, so it never answers either. The channel closes on `pagehide`
// (back/forward cache) and opens again on `pageshow`, so a page kept in that cache is not counted.
import { app } from "./config.ts";

/** The channel every tab of the app listens on. */
export const TAB_CHANNEL_NAME = `${app.id}:v1:tabs`;
/** How long an ask waits for an answer: a live tab answers at once, within a few ms. */
export const TAB_ANSWER_WAIT_MS = 300;

/** The two messages: a tab asks who else is open, every other tab that could be hurt answers. */
type TabMessage = "ask" | "here";

/** What an ask found: no tab that could be hurt, at least one, or no way to know (no BroadcastChannel). */
export type TabPresence = "alone" | "others" | "unknown";

let channel: BroadcastChannel | null = null;
/** Whether this tab may be handed over without an answer; set by {@link joinTabs}. */
let canBeLeft: () => boolean = () => false;
/** The asks waiting for an answer. */
const listeners = new Set<() => void>();

/** Opens this tab's channel, if the browser has one and it is not open. */
function open(): void {
  if (channel !== null || typeof BroadcastChannel === "undefined") return;
  const opened = new BroadcastChannel(TAB_CHANNEL_NAME);
  opened.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.data === "ask" && !canBeLeft()) opened.postMessage("here" satisfies TabMessage);
    else if (event.data === "here") for (const heard of [...listeners]) heard();
  });
  channel = opened;
}

/** Closes this tab's channel: a page that is hidden away (back/forward cache) or gone answers no one. */
function close(): void {
  channel?.close();
  channel = null;
}

/**
 * Makes this tab answer the others' asks while it is open. Call once, at the start.
 * @param canHandOver - true when this tab may take a new version without a word (page-state.ts `canHandOver`): then it
 *   stays silent; by default it always answers
 */
export function joinTabs(canHandOver: () => boolean = () => false): void {
  canBeLeft = canHandOver;
  open();
  window.addEventListener("pagehide", close);
  window.addEventListener("pageshow", open);
}

/**
 * Asks the app's other tabs and windows whether one of them could be hurt by an update now.
 * @param waitMs - how long to wait for an answer
 * @returns "others" as soon as one answers; "alone" when none did; "unknown" at once when there is no channel (no
 *   BroadcastChannel in this browser): an unknown answer never allows an automatic update
 */
export function askOtherTabs(waitMs = TAB_ANSWER_WAIT_MS): Promise<TabPresence> {
  const asking = channel;
  if (asking === null) return Promise.resolve("unknown");
  return new Promise((resolve) => {
    const done = (presence: TabPresence): void => {
      listeners.delete(heard);
      clearTimeout(timer);
      resolve(presence);
    };
    const heard = (): void => { done("others"); };
    const timer = setTimeout(() => { done("alone"); }, waitMs);
    listeners.add(heard);
    asking.postMessage("ask" satisfies TabMessage);
  });
}
