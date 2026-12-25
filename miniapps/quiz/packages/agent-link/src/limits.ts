// The link's limits (docs/agents/SPEC.md §2, PLAN §4): how large a frame, a tool or an answer may be, how many calls
// and frames in a window, how long the relay waits. The relay enforces them; the app can check itself before sending.

/** Longest tool name (the catalogue's `NAME_MAX`; test/limits.test.ts keeps the two equal). */
export const TOOL_NAME_MAX = 30;
/** Longest tool title, in UTF-16 units. */
export const TOOL_TITLE_MAX = 80;
/** Longest tool description, in UTF-16 units (the catalogue's is 500). */
export const TOOL_DESCRIPTION_MAX = 1_000;
/** The largest input schema of one tool, in UTF-8 bytes of its JSON (the catalogue's largest is about 3,000). */
export const TOOL_SCHEMA_MAX_BYTES = 8_192;
/** The most tools a `hello` may offer (the catalogue has 16). */
export const TOOLS_MAX = 40;
/** The largest `hello`, in UTF-8 bytes of its text (the catalogue's is about 15,000). */
export const HELLO_MAX_BYTES = 65_536;
/** The largest answer of the app (`result`): a tool's answer is at most 20,000 characters, of up to 4 bytes, and its JSON escapes. */
export const RESULT_MAX_BYTES = 131_072;
/** The largest frame the app may send: a `hello` or a `result`, whichever is larger. */
export const APP_FRAME_MAX_BYTES = Math.max(HELLO_MAX_BYTES, RESULT_MAX_BYTES);
/** The largest input of one call, in UTF-8 bytes of its JSON: a whole quiz in the draft format fits. */
export const CALL_INPUT_MAX_BYTES = 262_144;
/**
 * The most new quizzes that wait at the relay for one device while its app is closed (the inbox, SPEC §4d); a sixth is
 * refused with a sentence.
 */
export const INBOX_MAX = 5;
/** How long a waiting quiz is kept at the relay, in ms: 7 days; then the device's alarm deletes it. */
export const INBOX_KEEP_MS = 604_800_000;
/**
 * The most pictures a quiz made while the app is closed may name. The app fetches them when it adds the quiz, with
 * nobody waiting who could be told that it took too long: a live `create_quiz` has 25 s for its pictures and answers
 * "too long, send fewer" — the same amount, said before the quiz is kept instead of after.
 */
export const INBOX_PICTURES_MAX = 40;
/**
 * The most free clips (audio and video from Wikimedia Commons) a quiz made while the app is closed may name. The app downloads
 * them when it adds the quiz, with nobody there who asked: beyond this many the person is asked for the file instead.
 */
export const INBOX_CLIPS_MAX = 20;
/** The length of the app's public inbox key in a `hello`: an uncompressed P-256 point, 65 bytes, as base64url. */
export const INBOX_KEY_LENGTH = 87;
/** What sealing adds to a waiting quiz, in bytes: the version, the sender's one-time point, the nonce and the tag (seal.ts). */
export const SEAL_OVERHEAD_BYTES = 94;
/** The longest sealed quiz in an `inbox` frame, in base64url characters: the largest call's input, sealed. */
export const INBOX_SEALED_MAX = Math.ceil(((CALL_INPUT_MAX_BYTES + SEAL_OVERHEAD_BYTES) * 4) / 3);
/** The largest `inbox` frame: one sealed quiz and its envelope (the relay sends one quiz per frame). */
export const INBOX_FRAME_MAX_BYTES = INBOX_SEALED_MAX + 1_024;
/** The largest frame the relay sends: a `call` with the largest input, or an `inbox` with the largest sealed quiz, and its envelope. */
export const RELAY_FRAME_MAX_BYTES = Math.max(CALL_INPUT_MAX_BYTES + 1_024, INBOX_FRAME_MAX_BYTES);
/** Longest text of an answer, in UTF-16 units (the catalogue's whole answer is 20,000). */
export const RESULT_TEXT_MAX = 20_000;
/** Longest call id. */
export const CALL_ID_MAX = 36;
/** Longest host in a `linked` frame (a DNS name). */
export const HOST_MAX = 253;
/** Longest id of a sign-in (`link`); the relay makes 16 characters. */
export const LINK_ID_MAX = 43;
/** Shortest id of a sign-in: 96 random bits as base64url. */
export const LINK_ID_MIN = 16;
/** Longest name of an assistant in an `asking` or `links` frame, in UTF-16 units; the relay cuts a longer one. */
export const ASSISTANT_NAME_MAX = 60;
/** The most sign-ins a device keeps, waiting and allowed together: one more ends the oldest. */
export const LINKS_MAX = 8;
/** How long a sign-in waits for the app's `allow`, in ms; then it is ended. */
export const PENDING_LINK_MS = 600_000;
/** How deep a JSON value in a frame may nest. */
export const JSON_DEPTH_MAX = 32;

/** How long the relay waits for a call's `result`, in ms (SPEC §2: a tool answers within 30 s). */
export const CALL_TIMEOUT_MS = 30_000;
/** How many calls one device takes per {@link CALL_WINDOW_MS}; the next is answered "slow down" and never reaches the app. */
export const CALLS_PER_WINDOW = 30;
/** The window calls are counted in, in ms. */
export const CALL_WINDOW_MS = 10_000;
/** How many calls may wait for the app's answer at once; the app applies them one at a time. */
export const PENDING_CALLS_MAX = 8;
/** How many frames the app's socket may send per {@link FRAME_WINDOW_MS}; one more closes it. */
export const APP_FRAMES_PER_WINDOW = 120;
/** The window the app's frames are counted in, in ms. */
export const FRAME_WINDOW_MS = 10_000;
/** Bad frames (unknown, oversized, malformed) in a row that close a socket. */
export const BAD_FRAMES_TO_CLOSE = 5;
/** Frames a socket may send beyond the ones the relay asked for (a `result` per `call`, an answer per `asking`); one more closes it. */
export const FRAME_SLACK = 20;
/** How long a socket may wait before its `hello`, in ms; then the relay closes it. */
export const HELLO_WAIT_MS = 10_000;
/** Calls in a row that run out of time before the relay ends the link (`bye silent`). */
export const TIMEOUTS_TO_CLOSE = 3;
/** Sockets of one device that may wait for their `hello` at once; one more closes the oldest. */
export const WAITING_SOCKETS_MAX = 2;

/** The keep-alive texts on an open socket: not frames (no envelope); the relay's runtime answers without waking it. */
export const KEEPALIVE = { ping: "ping", pong: "pong" } as const;

/** The close codes the relay uses (4000–4999 are an application's own). */
export const CLOSE = { bye: 4000, badFrames: 4001, flooding: 4002 } as const;

/** A window of a rate limit: when it started and how many it has counted. */
export interface RateWindow {
  readonly start: number;
  readonly n: number;
}

/** An empty {@link RateWindow}. */
export const NO_WINDOW: RateWindow = { start: 0, n: 0 };

/**
 * Counts one more in a fixed window.
 * @param window - the window so far
 * @param now - milliseconds on the caller's clock
 * @param max - how many a window takes
 * @param ms - how long a window lasts
 * @returns the window after it, and whether this one was within the limit (one over is not counted)
 */
export function countIn(window: RateWindow, now: number, max: number, ms: number): { readonly window: RateWindow; readonly ok: boolean } {
  const current = now - window.start >= ms || now < window.start ? { start: now, n: 0 } : window;
  if (current.n >= max) return { window: current, ok: false };
  return { window: { start: current.start, n: current.n + 1 }, ok: true };
}

/**
 * Returns the length of a text in UTF-8 bytes, without encoding it.
 * @param text - any text
 */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit < 0xdc00 && index + 1 < text.length && (text.charCodeAt(index + 1) & 0xfc00) === 0xdc00) {
      // A surrogate pair: 4 bytes for its two units.
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * Tells whether a text is at most `maxBytes` UTF-8 bytes.
 * @param text - any text
 * @param maxBytes - the most bytes
 */
export function fitsBytes(text: string, maxBytes: number): boolean {
  // A UTF-16 unit is 1 to 3 UTF-8 bytes (a surrogate pair: 4 for 2 units).
  if (text.length > maxBytes) return false;
  if (text.length * 3 <= maxBytes) return true;
  return utf8Length(text) <= maxBytes;
}
