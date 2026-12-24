// "Play online" offered on the teams screen (online ARCHITECTURE §1 `online-offer.ts`, §6 step 1; SPEC B1; PLAN fences
// 2 and 3): the switch (on unless this device turned it off), the button beside "Play alone" with its notes (online-note.ts), and the lazy `import()` of
// the online host — its own chunk, fetched on the tap, or before the player starts when the saved game is online. With
// the switch off there is no offer: the player gets no extension and nothing online is
// fetched. Part of the Play chunk, with the button's stylesheet: offline the host's chunk cannot come, the note still must.
import "../styles/online-offer.css";
import type { OpenOutcome } from "@simeonts/quizzard-quiz-online/host";
import { type PlayerExtension, type ViewContext, pillButton } from "@simeonts/quizzard-quiz-player/kit";
import { Smartphone, createElement } from "lucide";
import { ONLINE_WORDS, type OnlineWords } from "../i18n/online.ts";
import { readOnlineSwitch, writeOnlineSwitch } from "../storage/online-switch.ts";
import { type HostSlot, hostSlot, waitForHost } from "./host-slot.ts";
import { type HostSource, langOf } from "./host-source.ts";
import { type OfferLook, type OfferNote, type ShownOffer, drawOffer } from "./online-note.ts";

/** The address flag that turns the switch on or off on this device: `#/quiz?online=on`, `#/quiz?online=off`. */
export const ONLINE_PARAM = "online";

/** The room server's origin, set by the build (app/vite.config.ts; the e2e build's is local); none under Vitest. */
const ROOMS: string | null = typeof __QUIZZARD_ROOMS__ === "string" ? __QUIZZARD_ROOMS__ : null;

/**
 * Reads the switch's flag from the address: the quiz tool's own query (`#/quiz?online=on`) — the creator keeps the address
 * it was opened with on all of its screens, so the flag is still there when Play starts.
 * @param hash - `location.hash`
 * @returns `true` for `on`, `false` for `off`, `null` when the address does not say
 */
export function switchFromAddress(hash: string): boolean | null {
  const start = hash.indexOf("?");
  if (start === -1) return null;
  const value = new URLSearchParams(hash.slice(start + 1)).get(ONLINE_PARAM);
  if (value === "on") return true;
  return value === "off" ? false : null;
}

/** Whether a stored game is one played online (its saved part, online/host `savedPart`). */
export function isOnlineSave(saved: unknown): boolean {
  return typeof saved === "object" && saved !== null && Object.hasOwn(saved, "online");
}

/** The note for a tap that opened no room; none when the room is open (or the player was left meanwhile). */
export function noteOf(outcome: OpenOutcome, words: OnlineWords, isConnected = false): string | null {
  const kind = noteKindOf(outcome, isConnected);
  return kind === null ? null : words[kind];
}

/**
 * Which note a tap's outcome shows. A request that got no answer is "no internet" only when the device says it is
 * offline; a device that says it is connected is told the room could not be reached (`isConnected`).
 */
function noteKindOf(outcome: OpenOutcome, isConnected: boolean): OfferNote {
  switch (outcome) {
    case "full":
    case "busy":
      return outcome;
    case "offline":
      return isConnected ? "unreachable" : "offline";
    case "error":
      return "failed";
    case "ok":
    case "detached":
    default:
      return null;
  }
}

/** What the offer is built from. */
export interface OfferOptions extends HostSource {
  /** Reads what storage holds for this quiz's game (anything); read only while the switch is on. */
  readonly saved: () => unknown;
}

/** The offer: the player's extension, when the player may start, and the page's Back in the lobby. */
export interface OnlineOffer {
  readonly extension: PlayerExtension;
  /**
   * Resolves once the online host is loaded for a saved game that is online, or is known not to come (`waitForHost`:
   * the game then goes on by hand) — at once for any other game. Never rejects.
   */
  readonly ready: Promise<void>;
  /** The page's Back while the room waits in its lobby (asks to close it); `null` = the player's own Back. */
  back(): Promise<boolean> | null;
}

/** "Play online", with the player's own pill and the mark of the screens on paper (H1). */
function playButton(words: OnlineWords): HTMLButtonElement {
  const button = pillButton("play", words.play, { class: "qp-button qp-online-start", "data-play-online": "", "data-focus": "play-online" });
  button.querySelector("svg")?.replaceWith(createElement(Smartphone, { width: 22, height: 22, "stroke-width": 1.75, "aria-hidden": "true" }));
  return button;
}

/** The offer for a switch that is on: the button under the teams, its notes, and the host's hooks. */
function createOffer(options: OfferOptions, slot: HostSlot): PlayerExtension {
  const words = ONLINE_WORDS[langOf(options.quiz)];
  let look: OfferLook = { isOpening: false, isOffline: !navigator.onLine, note: null };
  const shown = new Set<ShownOffer>();
  const redraw = (next: Partial<OfferLook>): void => {
    look = { ...look, ...next };
    for (const offer of shown) {
      if (offer.button.isConnected) drawOffer(offer, look, words);
      else shown.delete(offer);
    }
  };
  const tap = async (): Promise<void> => {
    if (look.isOpening || look.isOffline || look.note === "full") return;
    redraw({ isOpening: true, note: null });
    let note: OfferNote;
    try {
      note = noteKindOf(await (await slot.load()).open(), navigator.onLine);
    } catch {
      note = navigator.onLine ? "unreachable" : "offline"; // because the host's chunk could not be fetched
    }
    redraw({ isOpening: false, note });
  };
  const onConnection = (): void => { redraw({ isOffline: !navigator.onLine }); };
  return {
    ...slot.hooks,
    attach: (host) => {
      const detach = slot.hooks.attach(host);
      addEventListener("online", onConnection);
      addEventListener("offline", onConnection);
      return () => {
        removeEventListener("online", onConnection);
        removeEventListener("offline", onConnection);
        detach();
      };
    },
    teamsActions: (context: ViewContext) => {
      // A game that is online already has its room: the button would open a second one.
      if (context.state.online !== undefined) return [];
      const offer: ShownOffer = { button: playButton(words), note: null };
      offer.button.addEventListener("click", () => { void tap(); });
      // The bubble follows the button once the player has put it in its row.
      queueMicrotask(() => { if (offer.button.isConnected) drawOffer(offer, look, words); });
      drawOffer(offer, look, words);
      shown.add(offer);
      return [offer.button];
    },
  };
}

/**
 * Returns the offer of "Play online" for a game about to start, or nothing when the switch is off on this device. The
 * address may turn the switch on or off first (`?online=on|off`).
 * @param options - the creator, the quiz, its stored game and the creator's exit
 */
export function onlineOffer(options: OfferOptions): OnlineOffer | undefined {
  const { prefs } = options.app.context.storage;
  const flag = switchFromAddress(location.hash);
  if (flag !== null) writeOnlineSwitch(prefs, flag);
  if (!(flag ?? readOnlineSwitch(prefs)) || ROOMS === null) return undefined;
  const slot = hostSlot(options, ROOMS);
  // An online game left by a reload: the host is there before the player reads the game, so its room is taken back.
  // Offline it cannot come: the game goes on by hand, and the note says why.
  const offline = (): void => { options.app.context.shell.toast(ONLINE_WORDS[langOf(options.quiz)].offline, { tone: "error" }); };
  const ready = isOnlineSave(options.saved()) ? waitForHost(slot, offline) : Promise.resolve();
  return { extension: createOffer(options, slot), ready, back: () => slot.leave() };
}
