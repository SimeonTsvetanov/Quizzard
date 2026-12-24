// A draft's `audio` and `video` looked at before or instead of the reading (clips.ts): whether it names any — the relay
// asks this for an app whose reader would drop them without a word —, and the same draft with every clip asked for in
// plain words, for a quiz nobody can be asked to send again (the inbox: agents SPEC §4d, media SPEC §6).
import { WANTED_PER_QUIZ_MAX } from "../limits.ts";
import { CLIP_TYPES, givenClip, isPlainWords } from "./clips.ts";
import { PICTURE_NAMES, PROMPT_NAMES, type Raw, isRaw, pick } from "./reader.ts";

/** The round types whose questions play a clip; a round that names no type is a standard one. */
const PLAYS_CLIPS: readonly unknown[] = [undefined, null, "", "standard", "safe"];

/** The draft with every place that may name a clip changed: each question, and a round that is itself the task. */
function changePlaces(draft: unknown, change: (raw: Raw, playsClips: boolean) => Raw): unknown {
  if (!isRaw(draft) || !Array.isArray(draft["rounds"])) return draft;
  const rounds = (draft["rounds"] as readonly unknown[]).map((round) => {
    if (!isRaw(round)) return round;
    const type = typeof round["type"] === "string" ? round["type"].trim() : round["type"];
    const own = change(round, false);
    if (!Array.isArray(own["questions"])) return own;
    const questions = (own["questions"] as readonly unknown[]).map((question) => (isRaw(question) ? change(question, PLAYS_CLIPS.includes(type)) : question));
    return { ...own, questions };
  });
  return { ...draft, rounds };
}

/**
 * Whether a draft names audio or video in any of its rounds, readable or not.
 * @param draft - what an assistant wrote (anything)
 */
export function namesClips(draft: unknown): boolean {
  let isNamed = false;
  changePlaces(draft, (raw) => {
    isNamed ||= CLIP_TYPES.some((type) => givenClip(raw, type) !== undefined);
    return raw;
  });
  return isNamed;
}

/**
 * The draft with nothing left in its clips that can be refused: each asks the person for the file in the words it has —
 * else in the question's own —, with no free file and no part to keep; one that cannot be asked for there (another
 * round, beside a picture, more than a quiz waits for, no words) is left out.
 * @param draft - what an assistant wrote (anything)
 */
export function plainClips(draft: unknown): unknown {
  let asked = 0;
  return changePlaces(draft, (raw, playsClips) => {
    const type = CLIP_TYPES.find((one) => givenClip(raw, one) !== undefined);
    if (type === undefined) return raw;
    const rest = Object.fromEntries(Object.entries(raw).filter(([name]) => !(CLIP_TYPES as readonly string[]).includes(name)));
    const clip = givenClip(raw, type);
    const words = [isRaw(clip) ? clip["want"] : clip, pick(raw, PROMPT_NAMES)].find((text): text is string => typeof text === "string" && isPlainWords(text));
    if (!playsClips || words === undefined || pick(raw, PICTURE_NAMES) !== undefined || asked >= WANTED_PER_QUIZ_MAX) return rest;
    asked += 1;
    return { ...rest, [type]: words };
  });
}
