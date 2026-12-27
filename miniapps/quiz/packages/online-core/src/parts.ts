// Checks of the protocol's parts that messages carry (protocol.ts): an answer given, a question as a phone sees it, a
// clock, what a phone shows, a result and the two pictures. A `Given` is checked for shape and size only here; whether
// it fits the open question is `isGivenFor` (ON-02b).
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { type Check, type Members, between, byTag, count, fields, finite, flag, hero, id, list, literal, moment, nullable, oneOf, optional, seat, text, whole, where, bySeat, yes } from "./fields.ts";
import { ANSWER_TEXT_MAX, ASKS_MAX, EARLIER_MAX, LIST_ITEMS_MAX, MAX_SEATS, NAME_MAX, OPTIONS_MAX, OPTION_TEXT_MAX, POINTS_MAX, QUESTION_NUMBER_MAX, QUESTION_TEXT_MAX, RESULT_TEXT_MAX, RIGHT_TEXT_MAX, ROOM_LIFETIME_MS, ROUND_KIND_MAX, ROUND_NAME_MAX, ROUND_NUMBER_MAX, ROUND_QUESTIONS_MAX, ROUND_RULES_MAX, UNIT_MAX } from "./limits.ts";
import { type Clock, type FrozenQuestion, type FrozenSet, type HeldNumber, type HostPicture, type HostSeat, ONLINE_LANGUAGES, type OwnAnswer, type PhoneHead, type PhonePicture, type PhoneQuestion, type PhoneRound, type PhoneStanding, type Receipt, type Result, type RoomState, type SheetPicture, type Show } from "./protocol.ts";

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

/**
 * A question on show, with the others the screen asks and the round's earlier ones: each id once; earlier questions and
 * a clock that is only shown belong to a declared round.
 */
const questionShow: Check<QuestionShow> = where(
  fields<QuestionShow>({
    at: literal("question"), q: phoneQuestion, more: optional(list(phoneQuestion, MORE_MAX, 1)), clock, paused: optional(yes),
    earlier: optional(list(phoneQuestion, EARLIER_MAX, 1)), round: optional(id), soft: optional(yes),
  }),
  (shown) => isEachOnce([shown.q, ...(shown.more ?? []), ...(shown.earlier ?? [])].map((question) => question.id)) && (shown.round !== undefined || (shown.earlier === undefined && shown.soft === undefined)),
);

/** Checks a question's head: its number within its count and its words. */
const phoneHead: Check<PhoneHead> = where(
  fields<PhoneHead>({ id, no: questionNumber, of: questionNumber, text: text(QUESTION_TEXT_MAX) }),
  (head) => head.no <= head.of,
);

const roundNumber = whole(1, ROUND_NUMBER_MAX);

/** Checks a round as a phone shows it: its number within its count. */
const phoneRound: Check<PhoneRound> = where(
  fields<PhoneRound>({ no: roundNumber, of: roundNumber, name: text(ROUND_NAME_MAX), kind: text(ROUND_KIND_MAX, 1), rules: optional(text(ROUND_RULES_MAX)), from: optional(questionNumber), to: optional(questionNumber) }),
  (round) => round.no <= round.of && (round.from ?? 1) <= (round.to ?? QUESTION_NUMBER_MAX),
);

const points = between(-POINTS_MAX, POINTS_MAX);

/** Checks one team of a phone's leaderboard. */
const phoneStanding: Check<PhoneStanding> = fields<PhoneStanding>({ seat: optional(seat), name, hero, total: points, place: whole(1, MAX_SEATS), round: optional(points) });

/** Every team of a game, at most once each. */
const standingList = list(phoneStanding, MAX_SEATS);

const SHOW: Members<Show, "at"> = {
  lobby: fields({ at: literal("lobby") }),
  wait: fields({ at: literal("wait") }),
  question: questionShow,
  round: fields({ at: literal("round"), round: phoneRound }),
  answers: fields<Extract<Show, { at: "answers" }>>({ at: literal("answers"), round: phoneRound, next: optional(phoneRound) }),
  answer: fields({ at: literal("answer"), q: phoneHead, right: text(RIGHT_TEXT_MAX) }),
  task: fields<Extract<Show, { at: "task" }>>({ at: literal("task"), q: phoneHead, clock, paused: optional(yes), tiebreak: optional(yes) }),
  score: fields<Extract<Show, { at: "score" }>>({ at: literal("score"), round: phoneRound, teams: standingList, next: optional(phoneRound) }),
  board: fields<Extract<Show, { at: "board" }>>({ at: literal("board"), round: optional(phoneRound), teams: standingList, next: optional(phoneRound) }),
  break: fields({ at: literal("break"), clock }),
  black: fields({ at: literal("black") }),
  tiebreak: fields({ at: literal("tiebreak"), teams: standingList }),
  end: fields<Extract<Show, { at: "end" }>>({ at: literal("end"), teams: optional(standingList) }),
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
  no: optional(questionNumber),
  text: optional(text(RESULT_TEXT_MAX)),
});

const numbers = optional(bySeat(count));
const frozenQuestion = fields<FrozenQuestion>({ q: id, by: bySeat(given), at: numbers });

/** The members of what a lock froze: the open question's answers, and the other questions' (of the round, its sheet). */
export const FROZEN_SET_FIELDS = { q: id, by: bySeat(given), at: numbers, more: optional(list(frozenQuestion, ROUND_QUESTIONS_MAX - 1, 1)), round: optional(id), last: optional(yes) };

/** Whether a frozen set names each question once, and no more than its screen asked when it is not a round's sheet. */
export const isFrozenOnce = (frozen: FrozenSet): boolean =>
  isEachOnce([frozen.q, ...(frozen.more ?? []).map((each) => each.q)]) && (frozen.round !== undefined || (frozen.last === undefined && (frozen.more ?? []).length <= MORE_MAX));

/** Checks what a lock froze. */
export const frozenSet: Check<FrozenSet> = where(fields<FrozenSet>(FROZEN_SET_FIELDS), isFrozenOnce);

const heldNumber = fields<HeldNumber>({ q: id, n: count });

/** Checks what the quizmaster's device says it holds of one team's round. */
export const receipt: Check<Receipt> = where(
  fields<Receipt>({ round: id, have: list(heldNumber, ROUND_QUESTIONS_MAX) }),
  ({ have }) => isEachOnce(have.map((each) => each.q)),
);

const ownAnswer = fields<OwnAnswer>({ q: id, given: nullable(given), final: flag, n: optional(count) });
const sheetPicture = fields<SheetPicture>({ round: id, shut: optional(yes), own: list(ownAnswer, ROUND_QUESTIONS_MAX), questions: optional(list(phoneQuestion, ROUND_QUESTIONS_MAX, 1)) });

const hostSeat = fields<HostSeat>({ seat, name, hero, state: oneOf(["in", "away"]) });

/** Checks the room's whole picture as the host gets it. */
export const hostPicture: Check<HostPicture> = fields<HostPicture>({
  v: count,
  state: roomState,
  hostN: count,
  now: moment,
  seats: list(hostSeat, MAX_SEATS),
  open: optional(fields<NonNullable<HostPicture["open"]>>({ q: id, ends: nullable(moment), answered: list(seat, MAX_SEATS), round: optional(id) })),
  frozen: optional(frozenSet),
  sheet: optional(yes),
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
  sheet: optional(sheetPicture),
});
