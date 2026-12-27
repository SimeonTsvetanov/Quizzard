// Limits of "Play online" (docs/online/ARCHITECTURE.md §4): frame sizes and rates the room enforces, and the longest
// text or list a frame may carry. Numbers the quiz core's play entry exports are taken from it; the others repeat a
// number of the core or the player, and test/limits.test.ts pins each one equal to its original.
import { ANSWER_TEXT_MAX, LIST_ITEMS_MAX, MAX_TEAMS, PYRAMID_QUESTIONS, cut } from "@simeonts/quizzard-quiz-core/play";

export { ANSWER_TEXT_MAX, LIST_ITEMS_MAX };

/**
 * The largest frame a phone may send to the room, in UTF-8 bytes of its text, measured before `JSON.parse`.
 * @remarks
 * **An answer always fits (ON-02b).** Texts are limited in characters as people see them, and a character can be many
 * bytes, so `isGivenFor` adds a size rule: it accepts an answer only when the `answer` frame that carries it — this
 * question's id, the largest running number — has at most these bytes. Every accepted answer therefore fits one frame,
 * and the seat's confirmed answer (`q`, `n`, `given`) fits a socket attachment (16,384 bytes for the whole attachment,
 * STACK §5) with room to spare. The rule refuses nothing a phone's pads can write: a real question asks for at most
 * {@link ASKS_MAX} answers and a pad's field holds at most {@link ANSWER_TEXT_MAX} UTF-16 units (an input's
 * `maxlength`, as the player's pads have it): at most 900 bytes as JSON in 3-byte characters or escaped quotes, 600 in
 * 4-byte ones. So the largest Golden pyramid answer with a UUID question id is a frame of 3,755 bytes
 * (test/given.property.test.ts). Four answers of 300 four-byte characters each (4,955 bytes) are refused.
 */
export const PHONE_FRAME_MAX_BYTES = 4_096;
/**
 * The largest frame the host's device may send to the room, in UTF-8 bytes of its text, measured before `JSON.parse`.
 * @remarks
 * **Results are split by seat (ON-02b).** A `result` to thirteen seats can be larger: `resultFrames` puts as many seats
 * in each frame as fit, every frame with its own running number. One seat alone always fits: its `right` is cut to
 * {@link RIGHT_MAX_BYTES} by `rightText`, and its `own` answer was accepted by `isGivenFor`, so it is smaller than a
 * phone frame.
 */
export const HOST_FRAME_MAX_BYTES = 16_384;
/**
 * The largest frame the room sends a phone, in UTF-8 bytes: a picture of a Golden pyramid carries its four questions and
 * the team's own answers to all four. The largest — prompts of {@link QUESTION_TEXT_MAX} four-byte characters, every
 * field of the answers full of three-byte ones — is about 18,300 bytes (test/limits-sizes.test.ts), over
 * {@link HOST_FRAME_MAX_BYTES}; a phone reads the room's frames with this limit.
 */
export const PHONE_DOWN_MAX_BYTES = 32_768;
/** How many frames a phone's socket may send per {@link FRAME_WINDOW_MS} (SPEC O9). */
export const PHONE_FRAMES_PER_WINDOW = 20;
/**
 * How many frames the host's socket may send per {@link FRAME_WINDOW_MS}; one more closes it (`rate`), as a phone's.
 * @remarks
 * The measured game (services/rooms/scripts/play-game.ts) sends 4 host frames a question; an honest question needs at
 * most about 3 + 2 a seat (`show`, `lock`, a clock change; a `result` per seat at the reveal and with the points): 29
 * for 13 seats, 65 for 30. A host back after a long time away re-sends its outbox at once: past the allowance it is
 * closed, reconnects and goes on from the room's picture, so every connection moves it forward.
 */
export const HOST_FRAMES_PER_WINDOW = 120;
/** The window a socket's frames are counted in, in ms. */
export const FRAME_WINDOW_MS = 10_000;
/**
 * The largest attachment a socket may carry, in bytes as the runtime serializes it (STACK §5; workerd says "A WebSocket
 * 'attachment' cannot be larger than 16384 bytes", measured 2026-12-16: a two-byte string costs 2 bytes a UTF-16 unit, a
 * Latin-1 one 1). The room refuses an answer (`size`) that would make a phone's attachment larger, never throws.
 */
export const ATTACHMENT_MAX_BYTES = 16_384;

/**
 * Tells whether a value certainly fits a socket attachment: twice the UTF-16 units of its JSON (the runtime spends at most
 * 2 bytes a unit on a string, and no more than JSON on keys and numbers) is at most {@link ATTACHMENT_MAX_BYTES}.
 * @param value - what the shell serializes (the connection id with the machine's attachment)
 */
export function fitsAttachment(value: unknown): boolean {
  return 2 * JSON.stringify(value).length <= ATTACHMENT_MAX_BYTES;
}
/** Bad frames (unknown, oversized, malformed, the other role's) in a row that close a socket. */
export const BAD_FRAMES_TO_CLOSE = 5;

/**
 * The keep-alive text a client sends on an open socket; not a protocol frame (no envelope), so it never reaches
 * `readFrame`. The room answers it with {@link KEEPALIVE_PONG} without waking (the Worker's `setWebSocketAutoResponse`).
 */
export const KEEPALIVE_PING = "ping";
/** The room's answer to {@link KEEPALIVE_PING}: proof that the socket is alive; never read as a frame. */
export const KEEPALIVE_PONG = "pong";
/** How often a client sends {@link KEEPALIVE_PING} while its socket is open, in ms. */
export const KEEPALIVE_EVERY_MS = 25_000;
/**
 * How long a client waits after a ping for the pong (or any frame), in ms; then the socket counts as lost: the link
 * is away and it reconnects (a socket on a dead network may never fire `close`).
 */
export const KEEPALIVE_WAIT_MS = 10_000;

/** Teams in play in one room: the quiz's most teams. */
export const MAX_SEATS = MAX_TEAMS;
/** The longest team name, in characters: the player's `TEAM_NAME_MAX`. */
export const NAME_MAX = 40;
/** The longest question text, in characters: the quiz core's `PROMPT_MAX`. */
export const QUESTION_TEXT_MAX = 500;
/** The most options of a `choice` question: the quiz core's `MAX_OPTIONS`. */
export const OPTIONS_MAX = 8;
/** The longest option text, in characters: the quiz core's `OPTION_TEXT_MAX`. */
export const OPTION_TEXT_MAX = 120;
/** The longest unit of a number, in characters: the quiz core's `NUMBER_UNIT_MAX`. */
export const UNIT_MAX = 20;
/** A room is gone ten hours after it was made, whatever its state (SPEC O7, changed by the owner on 2026-12-15); no clock runs longer. */
export const ROOM_LIFETIME_MS = 10 * 60 * 60 * 1000;
/** A room is gone thirty minutes after the host ends the game, or at its lifetime when that comes first (SPEC O7). */
export const ROOM_AFTER_END_MS = 30 * 60 * 1000;
/**
 * How many heroes a team can pick from: the player's mascots (test/limits.test.ts pins it). A hero another team has is
 * refused while fewer than this many are taken: with as many heroes as seats (`MAX_SEATS`; test/room.test.ts holds
 * `HERO_COUNT` ≥ `MAX_SEATS`) a team that may still come in always finds a free one, so a hero is never picked twice
 * (SPEC O2). Only a full room has every hero taken, and then nobody joins and a seat's `edit` can only keep its own.
 */
export const HERO_COUNT = 13;

/** The length of a host key or a seat token: 16 random bytes in base64url, without padding. */
export const SECRET_LENGTH = 22;
/** The longest id (a question's, an option's) a frame may carry; quiz ids are UUIDs (36). */
export const ID_MAX = 128;
/** The longest hero id; the player's are short words like "banana-nerd". */
export const HERO_ID_MAX = 40;
/** The longest right answer of a result, as text; a result goes to every seat in one host frame. */
export const RIGHT_TEXT_MAX = 1_000;
/** The most bytes of a result's right answer as JSON (its UTF-8 bytes with quotes and escapes): about a thousand characters. */
export const RIGHT_MAX_BYTES = 4_096;
/**
 * The most answers a real question asks for: the Golden pyramid's last question (`PYRAMID_QUESTIONS`, the only round
 * kind with `answersAt`; test/limits-sizes.test.ts checks every built-in kind). A hand-written file can have a longer
 * pyramid; its answers are still checked by size, so nothing larger than a frame is ever accepted.
 */
export const ASKS_MAX = PYRAMID_QUESTIONS;
/** The most questions of one round: the quiz core's `MAX_QUESTIONS_PER_ROUND`; a round's sheet holds no more. */
export const ROUND_QUESTIONS_MAX = 50;
/**
 * The most earlier questions of a round a show carries beside the ones on the screen (docs/online/EARLIER-ANSWERS.md):
 * the newest. In a longer round the oldest can no longer be changed; what the teams gave for them stays.
 */
export const EARLIER_MAX = 24;
/**
 * The most bytes of a show that carries earlier questions, as JSON: the host leaves the oldest out until it fits, so the
 * frame stays under {@link HOST_FRAME_MAX_BYTES} and a phone's picture has room for the team's answers. 25 choice questions
 * of 100 letters with four options are 12,185 bytes (test/sheet-limits.test.ts); written questions need about half.
 */
export const EARLIER_SHOW_MAX_BYTES = 14_000;
/**
 * The most bytes of answers a round's sheet can hold in the room's row: every seat's every answer as large as a phone
 * may send one. SQLite takes a row of 8 MB (STACK §2, read again 2026-12-27); a real sheet is far smaller — 13 teams,
 * 50 answers of 30 letters: about 60 KB.
 */
export const SHEET_MAX_BYTES = MAX_TEAMS * ROUND_QUESTIONS_MAX * PHONE_FRAME_MAX_BYTES;
/** The highest question number; a quiz has at most 20 rounds of 50 questions. */
export const QUESTION_NUMBER_MAX = 9_999;
/** The highest round number a phone is told; a quiz has at most 20 rounds (the quiz core's `MAX_ROUNDS`). */
export const ROUND_NUMBER_MAX = 99;
/** The longest round name, in characters: the quiz core's `ROUND_NAME_MAX`. */
export const ROUND_NAME_MAX = 60;
/** The longest round rules text, in characters: the quiz core's `RULES_MAX`. */
export const ROUND_RULES_MAX = 600;
/** The longest round kind id. */
export const ROUND_KIND_MAX = 40;
/** The longest question text a result carries for the round's points screen, in characters. */
export const RESULT_TEXT_MAX = 200;
/** The most points a total on a phone's board may show, either way: far above anything a game adds up. */
export const POINTS_MAX = 1_000_000;

/**
 * Tells whether a text is at most `max` characters long, counted as the quiz core's `cut` counts them (what a person
 * sees as one character), so a name the player cut to {@link NAME_MAX} always fits.
 * @param text - any text
 * @param max - the most characters allowed
 */
export function fitsCharacters(text: string, max: number): boolean {
  return cut(text, max) === text;
}

/**
 * The most UTF-16 units a text may have per character of its limit. Characters are counted as people see them, so
 * without this one letter with a thousand combining marks ("Zalgo") is one character; eight units hold every common
 * character — an emoji family of three (`👨‍👩‍👧`) is eight — and a name of 40 is at most 320 units.
 */
export const UNITS_PER_CHARACTER = 8;

/**
 * Tells whether a text fits a limit of `max` characters: at most `max` characters as {@link fitsCharacters} counts them,
 * and at most `max` × {@link UNITS_PER_CHARACTER} UTF-16 units. Every text field of a frame is read by this rule.
 * @param text - any text
 * @param max - the most characters allowed
 */
export function fitsText(text: string, max: number): boolean {
  return text.length <= max * UNITS_PER_CHARACTER && fitsCharacters(text, max);
}

/**
 * Cuts a text to a limit of `max` characters by the rule of {@link fitsText}: whole characters only, as the quiz core's
 * `cut` cuts, then whole characters off the end while it has more units than the limit allows.
 * @param text - any text
 * @param max - the most characters allowed
 * @returns a text that `fitsText(…, max)` accepts
 */
export function cutText(text: string, max: number): string {
  const short = cut(text, max);
  const units = max * UNITS_PER_CHARACTER;
  if (short.length <= units) return short;
  let kept = "";
  for (const { segment } of new Intl.Segmenter().segment(short)) {
    if (kept.length + segment.length > units) break;
    kept += segment;
  }
  return kept;
}

const isHighSurrogate = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff;
const isLowSurrogate = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff;

/**
 * Counts the UTF-8 bytes of a text, as a socket sends it; a lone surrogate counts as the 3 bytes of U+FFFD.
 * @param text - any text
 */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (isHighSurrogate(unit) && isLowSurrogate(text.charCodeAt(index + 1))) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * Tells whether a text fits in `maxBytes` UTF-8 bytes, without counting when its length alone decides.
 * @param text - a frame's text
 * @param maxBytes - the limit, in bytes
 */
export function fitsBytes(text: string, maxBytes: number): boolean {
  // A UTF-16 unit is 1 to 3 UTF-8 bytes (a surrogate pair: 4 for 2 units).
  if (text.length > maxBytes) return false;
  if (text.length * 3 <= maxBytes) return true;
  return utf8Length(text) <= maxBytes;
}
