// The "Audio and video" part of the guide (draft/guide.ts; agents media SPEC §5d): how a question asks for a sound or a
// film — a file of the person's own, described so that they find it, or a free clip on Wikimedia Commons. Only an
// assistant that works through tools reads it: the pasted guide gets it after the owner's try of the beta. Built from
// the limits the reader checks (clips.ts), and short, because it is read at the start of every session.
import * as limits from "../limits.ts";
import { FREE_PLAYS } from "./clips.ts";

/** What an article's free sound may be, as the guide lists it. */
const PLAYS = FREE_PLAYS.audio.map((one) => `\`${one}\``).join(", ");
/** The same of its free film. */
const FILM_PLAYS = FREE_PLAYS.video.map((one) => `\`${one}\``).join(", ");

/** The "Audio and video" section of the guide for tools. */
export function clipSection(): readonly string[] {
  return [
    "## Audio and video",
    "You cannot send, fetch or hear a file. A question says which file it needs: the person adds their own, or Quizmage fetches a free clip from Wikimedia Commons — from nowhere else, so NEVER give a web address.",
    [
      "In a standard or Safe round a question may have ONE of `audio`, `video` and `picture`; its text still goes in `q`.",
      `- The person's file: \`"audio": { "want": "Bohemian Rhapsody by Queen, the opera part", "name": "Bohemian Rhapsody", "from": 185, "to": 205 }\`. \`want\` (required, up to ${String(limits.WANTED_TEXT_MAX)} characters): words the person can find it by. \`name\` (up to ${String(limits.WANTED_NAME_MAX)}): words of its file name. \`from\`, \`to\`: the part to keep, in seconds of the file. A text alone is its \`want\`.`,
      `- A free clip: add \`free\` — \`{ "of": "Bulgaria", "play": "anthem" }\` (\`of\`: a Wikipedia article's exact title; \`play\`: ${PLAYS}; in \`video\` ${FILM_PLAYS}) or \`"File:….ogg"\`, only as find_free_media returned it, NEVER from memory. Keep \`want\`: the person is asked for that when the free one cannot be had — some devices cannot take a free video.`,
    ].join("\n"),
    [
      "Rules:",
      "- Free first for what is free by nature: anthems, speeches, animals, classical recordings, pronunciations, rocket launches.",
      "- Chart music, films and TV are never free: `want` without `free`, and in `note` what the host should accept.",
      "- Never tell the person to download or record a file from YouTube, Spotify or another site; ask only for a file they have the right to use.",
      `- Keep 10–30 s (at least ${String(limits.CUT_MIN_SECONDS)}); a free clip without \`from\` and \`to\` is kept whole up to 3 minutes, of a longer one only the first minute. A quiz waits for at most ${String(limits.WANTED_PER_QUIZ_MAX)} files.`,
    ].join("\n"),
  ];
}
