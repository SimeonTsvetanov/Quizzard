// "Play online" offered on the teams screen (online ARCHITECTURE §1 `online-offer.ts`, §6 step 1; SPEC B1; PLAN fences
// 2 and 3): the beta switch, the button beside "Play alone", and the lazy `import()` of the online host — its own chunk,
// fetched on the tap, or before the player starts when the saved game is online. With the switch off (everyone, until
// ON-10) there is no offer: the player gets no extension and nothing online is fetched. Part of the Play chunk.
import type { OpenOutcome } from "@simeonts/quizzard-quiz-online/host";
import { type PlayerExtension, type ViewContext, pillButton } from "@simeonts/quizzard-quiz-player/kit";
import { Smartphone, createElement } from "lucide";
import { ONLINE_WORDS, type OnlineWords } from "../i18n/online.ts";
import { readOnlineSwitch, writeOnlineSwitch } from "../storage/online-switch.ts";
import { type HostSlot, type HostSource, hostSlot, langOf, waitForHost } from "./host-slot.ts";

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
export function noteOf(outcome: OpenOutcome, words: OnlineWords): string | null {
  switch (outcome) {
    case "full":
      return words.full;
    case "busy":
      return words.busy;
    case "offline":
      return words.offline;
    case "error":
      return words.failed;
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

/** The offer: the player's extension, and when the player may start. */
export interface OnlineOffer {
  readonly extension: PlayerExtension;
  /**
   * Resolves once the online host is loaded for a saved game that is online, or is known not to come (`waitForHost`:
   * the game then goes on by hand) — at once for any other game. Never rejects.
   */
  readonly ready: Promise<void>;
}

/** "Play online", with the player's own pill and the mark of the screens on paper (H1). */
function playButton(words: OnlineWords, isOpening: boolean): HTMLButtonElement {
  const button = pillButton("play", isOpening ? words.opening : words.play, { "data-play-online": "" });
  button.querySelector("svg")?.replaceWith(createElement(Smartphone, { width: 22, height: 22, "stroke-width": 1.75, "aria-hidden": "true" }));
  setOpening(button, words, isOpening);
  return button;
}

/** The button busy while the room opens, or ready again. */
function setOpening(button: HTMLButtonElement, words: OnlineWords, isOpening: boolean): void {
  const label = button.querySelector("span");
  if (label) label.textContent = isOpening ? words.opening : words.play;
  button.toggleAttribute("aria-busy", isOpening);
  if (isOpening) button.setAttribute("aria-disabled", "true");
  else button.removeAttribute("aria-disabled");
}

/** The offer for a switch that is on: the button under the teams, and the host's hooks. */
function createOffer(options: OfferOptions, slot: HostSlot): PlayerExtension {
  const words = ONLINE_WORDS[langOf(options.quiz)];
  const notify = (message: string): void => { options.app.context.shell.toast(message, { tone: "error" }); };
  let isOpening = false;
  let shown: HTMLButtonElement | null = null;
  const opening = (isNow: boolean): void => {
    isOpening = isNow;
    if (shown) setOpening(shown, words, isNow);
  };
  const tap = async (): Promise<void> => {
    if (isOpening) return;
    if (!navigator.onLine) {
      notify(words.offline);
      return;
    }
    opening(true);
    let note: string | null;
    try {
      note = noteOf(await (await slot.load()).open(), words);
    } catch {
      // Because the host's chunk could not be fetched: the connection is gone.
      note = words.offline;
    }
    opening(false);
    if (note !== null) notify(note);
  };
  return {
    ...slot.hooks,
    teamsActions: (context: ViewContext) => {
      // A game that is online already has its room: the button would open a second one.
      if (context.state.online !== undefined) return [];
      shown = playButton(words, isOpening);
      shown.addEventListener("click", () => { void tap(); });
      return [shown];
    },
  };
}

/**
 * Returns the offer of "Play online" for a game about to start, or nothing when the switch is off on this device. The
 * address may turn the switch on or off first (`?online=on|off`).
 * @param options - the creator, the quiz and its stored game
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
  return { extension: createOffer(options, slot), ready };
}
