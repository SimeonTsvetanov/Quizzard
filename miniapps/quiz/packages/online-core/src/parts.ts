// Checks of the protocol's parts that messages carry (protocol.ts): an answer given, a question as a phone sees it, a
// clock, what a phone shows, a result and the two pictures. A `Given` is checked for shape and size only here; whether
// it fits the open question is `isGivenFor` (ON-02b).
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { type Check, type Members, between, byTag, count, fields, finite, flag, hero, id, list, literal, moment, nullable, oneOf, optional, seat, text, whole, where, bySeat, yes } from "./fields.ts";
import { ANSWER_TEXT_MAX, ASKS_MAX, LIST_ITEMS_MAX, MAX_SEATS, NAME_MAX, OPTIONS_MAX, OPTION_TEXT_MAX, QUESTION_NUMBER_MAX, QUESTION_TEXT_MAX, RIGHT_TEXT_MAX, ROOM_LIFETIME_MS, UNIT_MAX } from "./limits.ts";
import { type Clock, type FrozenQuestion, type FrozenSet, type HostPicture, type HostSeat, ONLINE_LANGUAGES, type OwnAnswer, type PhonePicture, type PhoneQuestion, type Result, type RoomState, type Show } from "./protocol.ts";

/** Checks a room's state. */
export const roomState: Check<RoomState> = oneOf(["lobby", "idle", "open", "locked", "ended"]);

/** Checks a language a phone can be shown in. */
export const lang: Check<PhonePicture["lang"]> = oneOf(ONLINE_LANGUAGES);

/** Checks a team name: at most {@link NAME_MAX} characters. */
export const name: Check<string> = text(NAME_MAX);

const answerText = text(ANSWER_TEXT_MAX);

const GIVEN: Members<Given, "type"> = {
  choice: fields({ type: literal("choice"), picked: list(id, OPTIONS_MAX) }),
  trueFalse: fields({ type: literal("trueFalse"), value: flag }),
  open: fields({ type: literal("open"), text: answerText }),
  number: fields({ type: literal("number"), text: answerText }),
  digit: fields({ type: literal("digit"), digit: whole(0, 9) }),
  list: fields({ type: literal("list"), items: list(answerText, LIST_ITEMS_MAX) }),
};

// Safe: GIVEN has exactly one key per answer type (Members makes the compiler name a missing one).
const GIVEN_TYPES = Object.keys(GIVEN) as readonly Given["type"][];

/** Checks an answer as a phone gives it: its type, and each part's type and size. */
export const given: Check<Given> = byTag<Given>("type", GIVEN);

const option = fields<{ readonly id: string; readonly text: string }>({ id, text: text(OPTION_TEXT_MAX) });
const questionNumber = whole(1, QUESTION_NUMBER_MAX);

/** Checks a question as a phone sees it; its number is within its count, and only a choice has several right options. */
export const phoneQuestion: Check<PhoneQuestion> = where(
  fields<PhoneQuestion>({
    id,
    no: questionNumber,
    of: questionNumber,
    text: text(QUESTION_TEXT_MAX),
    type: oneOf(GIVEN_TYPES),
    options: optional(list(option, OPTIONS_MAX, 1)),
    several: optional(yes),
    asks: optional(whole(1, LIST_ITEMS_MAX)),
    unit: optional(text(UNIT_MAX)),
  }),
  (question) => question.no <= question.of && (question.several === undefined || question.type === "choice"),
);

/** Checks the host's clock: none, or running or paused with at most a room's lifetime left. */
export const clock: Check<Clock> = nullable(fields({ run: flag, leftMs: between(0, ROOM_LIFETIME_MS) }));

/** The most other questions one screen shows besides its first: the rest of a Golden pyramid. */
const MORE_MAX = ASKS_MAX - 1;

/** Whether every id of a list is there once. */
const isEachOnce = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

type QuestionShow = Extract<Show, { at: "question" }>;

/** A question on show, with the others the screen asks: each id once. */
const questionShow: Check<QuestionShow> = where(
  fields<QuestionShow>({ at: literal("question"), q: phoneQuestion, more: optional(list(phoneQuestion, MORE_MAX, 1)), clock }),
  (shown) => isEachOnce([shown.q.id, ...(shown.more ?? []).map((question) => question.id)]),
);

const SHOW: Members<Show, "at"> = {
  lobby: fields({ at: literal("lobby") }),
  wait: fields({ at: literal("wait") }),
  question: questionShow,
  end: fields({ at: literal("end") }),
};

/** Checks what a phone shows. */
export const show: Check<Show> = byTag<Show>("at", SHOW);

/** Checks one team's result for one question. */
export const result: Check<Result> = fields<Result>({
  q: id,
  right: text(RIGHT_TEXT_MAX),
  own: nullable(given),
  mark: oneOf(["right", "wrong", "wait"]),
  points: nullable(finite),
});

const frozenQuestion = fields<FrozenQuestion>({ q: id, by: bySeat(given) });

/** The members of what a lock froze: the open question's answers, and the other questions' — each id once. */
export const FROZEN_SET_FIELDS = { q: id, by: bySeat(given), more: optional(list(frozenQuestion, MORE_MAX, 1)) };

/** Whether a frozen set names each question once. */
export const isFrozenOnce = (frozen: FrozenSet): boolean => isEachOnce([frozen.q, ...(frozen.more ?? []).map((each) => each.q)]);

/** Checks what a lock froze. */
export const frozenSet: Check<FrozenSet> = where(fields<FrozenSet>(FROZEN_SET_FIELDS), isFrozenOnce);

const ownAnswer = fields<OwnAnswer>({ q: id, given: nullable(given), final: flag });

const hostSeat = fields<HostSeat>({ seat, name, hero, state: oneOf(["in", "away"]) });

/** Checks the room's whole picture as the host gets it. */
export const hostPicture: Check<HostPicture> = fields<HostPicture>({
  v: count,
  state: roomState,
  hostN: count,
  now: moment,
  seats: list(hostSeat, MAX_SEATS),
  open: optional(fields({ q: id, ends: nullable(moment), answered: list(seat, MAX_SEATS) })),
  frozen: optional(frozenSet),
});

/** Checks the room's whole picture as a phone gets it. */
export const phonePicture: Check<PhonePicture> = fields<PhonePicture>({
  v: count,
  state: roomState,
  now: moment,
  lang,
  name,
  hero,
  n: count,
  show,
  ends: nullable(moment),
  own: optional(ownAnswer),
  ownMore: optional(list(ownAnswer, MORE_MAX, 1)),
});
