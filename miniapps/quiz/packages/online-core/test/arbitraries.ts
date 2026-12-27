// fast-check arbitraries of valid protocol messages, within every limit (limits.ts), for the guard tests. Optional
// fields are left out (never `undefined`) and numbers avoid -0, so a message survives JSON and `toEqual` unchanged.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";
import {
  ANSWER_TEXT_MAX,
  ASKS_MAX,
  type Clock,
  type FrozenSet,
  type HostDown,
  type HostPicture,
  type HostUp,
  LIST_ITEMS_MAX,
  MAX_SEATS,
  NAME_MAX,
  ONLINE_LANGUAGES,
  OPTIONS_MAX,
  OPTION_TEXT_MAX,
  type PhoneDown,
  type PhoneHead,
  type PhonePicture,
  type PhoneQuestion,
  type PhoneRound,
  type PhoneStanding,
  POINTS_MAX,
  type PhoneUp,
  QUESTION_NUMBER_MAX,
  QUESTION_TEXT_MAX,
  RESULT_TEXT_MAX,
  RIGHT_TEXT_MAX,
  type Receipt,
  ROOM_LIFETIME_MS,
  ROUND_KIND_MAX,
  ROUND_NAME_MAX,
  ROUND_NUMBER_MAX,
  ROUND_RULES_MAX,
  type Result,
  type RoomState,
  type Seat,
  type Show,
  UNIT_MAX,
} from "../src/index.ts";

/** Any text of at most `max` code points (lone surrogates too): never more characters than code points. */
export const textOf = (max: number, min = 0): fc.Arbitrary<string> => fc.string({ unit: "binary", minLength: min, maxLength: max });
const noMinusZero = (value: number): number => (value === 0 ? 0 : value);

export const anyId = textOf(36, 1);
export const anyHero = fc.stringMatching(/^[a-z0-9-]{1,40}$/);
export const anySecret = fc.stringMatching(/^[A-Za-z0-9_-]{22}$/);
export const anySeat: fc.Arbitrary<Seat> = fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER });
export const anyCount = fc.maxSafeNat();
export const anyName = textOf(NAME_MAX);
const anyMoment = fc.maxSafeNat();
const anyState: fc.Arbitrary<RoomState> = fc.constantFrom("lobby", "idle", "open", "locked", "ended");

/** Any object keyed by seat, at most {@link MAX_SEATS} entries. */
export function bySeat<T>(value: fc.Arbitrary<T>): fc.Arbitrary<Record<Seat, T>> {
  return fc.dictionary(anySeat.map(String), value, { maxKeys: MAX_SEATS });
}

export const anyGiven: fc.Arbitrary<Given> = fc.oneof(
  fc.record({ type: fc.constant("choice" as const), picked: fc.array(anyId, { maxLength: OPTIONS_MAX }) }),
  fc.record({ type: fc.constant("trueFalse" as const), value: fc.boolean() }),
  fc.record({ type: fc.constant("open" as const), text: textOf(ANSWER_TEXT_MAX) }),
  fc.record({ type: fc.constant("number" as const), text: textOf(ANSWER_TEXT_MAX) }),
  fc.record({ type: fc.constant("digit" as const), digit: fc.integer({ min: 0, max: 9 }) }),
  fc.record({ type: fc.constant("list" as const), items: fc.array(textOf(ANSWER_TEXT_MAX), { maxLength: LIST_ITEMS_MAX }) }),
);

export const anyQuestion: fc.Arbitrary<PhoneQuestion> = fc
  .record(
    {
      id: anyId,
      no: fc.integer({ min: 1, max: QUESTION_NUMBER_MAX }),
      more: fc.nat({ max: QUESTION_NUMBER_MAX }),
      text: textOf(QUESTION_TEXT_MAX),
      type: fc.constantFrom<Given["type"]>("choice", "trueFalse", "open", "number", "digit", "list"),
      options: fc.array(fc.record({ id: anyId, text: textOf(OPTION_TEXT_MAX) }), { minLength: 1, maxLength: OPTIONS_MAX }),
      asks: fc.integer({ min: 1, max: LIST_ITEMS_MAX }),
      unit: textOf(UNIT_MAX),
    },
    { requiredKeys: ["id", "no", "more", "text", "type"] },
  )
  .map(({ more, ...question }) => ({ ...question, of: Math.min(QUESTION_NUMBER_MAX, question.no + more) }));

export const anyClock: fc.Arbitrary<Clock> = fc.option(fc.record({ run: fc.boolean(), leftMs: fc.double({ min: 0, max: ROOM_LIFETIME_MS, noNaN: true }).map(noMinusZero) }), { nil: null });

/** Up to ASKS_MAX − 1 other questions of a screen (a Golden pyramid's) beside its first: each id once, never the first's. */
const othersOf = <T>(items: fc.Arbitrary<T>, idOf: (item: T) => string): fc.Arbitrary<readonly [T, readonly T[]]> =>
  fc.tuple(items, fc.uniqueArray(items, { maxLength: ASKS_MAX - 1, selector: idOf })).map(([first, others]) => [first, others.filter((other) => idOf(other) !== idOf(first))] as const);

/** Any question head: its number within its count. */
const anyHead: fc.Arbitrary<PhoneHead> = fc
  .record({ id: anyId, no: fc.integer({ min: 1, max: QUESTION_NUMBER_MAX }), more: fc.nat({ max: QUESTION_NUMBER_MAX }), text: textOf(QUESTION_TEXT_MAX) })
  .map(({ more, ...head }) => ({ ...head, of: Math.min(QUESTION_NUMBER_MAX, head.no + more) }));

/** Any round: its number within its count, its first question at or before its last. */
const anyRound: fc.Arbitrary<PhoneRound> = fc
  .record(
    {
      no: fc.integer({ min: 1, max: ROUND_NUMBER_MAX }),
      more: fc.nat({ max: ROUND_NUMBER_MAX }),
      name: textOf(ROUND_NAME_MAX),
      kind: textOf(ROUND_KIND_MAX, 1),
      rules: textOf(ROUND_RULES_MAX),
      span: fc.tuple(fc.integer({ min: 1, max: QUESTION_NUMBER_MAX }), fc.nat({ max: QUESTION_NUMBER_MAX })),
    },
    { requiredKeys: ["no", "more", "name", "kind"] },
  )
  .map(({ more, span, ...round }) => ({ ...round, of: Math.min(ROUND_NUMBER_MAX, round.no + more), ...(span === undefined ? {} : { from: span[0], to: Math.min(QUESTION_NUMBER_MAX, span[0] + span[1]) }) }));

const anyPoints = fc.integer({ min: -POINTS_MAX, max: POINTS_MAX }).map(noMinusZero);

const anyStanding: fc.Arbitrary<PhoneStanding> = fc.record(
  { seat: anySeat, name: anyName, hero: anyHero, total: anyPoints, place: fc.integer({ min: 1, max: MAX_SEATS }), round: anyPoints },
  { requiredKeys: ["name", "hero", "total", "place"] },
);
const anyStandings = fc.array(anyStanding, { maxLength: MAX_SEATS });
const maybe = <T>(value: fc.Arbitrary<T>): fc.Arbitrary<T | undefined> => fc.option(value, { nil: undefined });

/** A question of a declared round: with its earlier questions, its clock the room's or only shown. */
const anyRoundShow: fc.Arbitrary<Show> = fc
  .record({ questions: fc.uniqueArray(anyQuestion, { minLength: 1, maxLength: 8, selector: (question) => question.id }), clock: anyClock, round: anyId, soft: fc.boolean() })
  .map(({ questions: [q, ...earlier], clock, round, soft }): Show => (q === undefined ? { at: "wait" } : { at: "question", q, clock, ...(earlier.length === 0 ? {} : { earlier }), round, ...(soft ? { soft: true as const } : {}) }));

export const anyShow: fc.Arbitrary<Show> = fc.oneof(
  anyRoundShow,
  fc.constant({ at: "lobby" as const }),
  fc.constant({ at: "wait" as const }),
  fc.tuple(othersOf(anyQuestion, (question) => question.id), anyClock, fc.boolean()).map(([[q, more], clock, paused]): Show => ({ at: "question", q, ...(more.length === 0 ? {} : { more }), clock, ...(paused ? { paused: true as const } : {}) })),
  anyRound.map((round): Show => ({ at: "round", round })),
  fc.tuple(anyRound, maybe(anyRound)).map(([round, next]): Show => ({ at: "answers", round, ...(next === undefined ? {} : { next }) })),
  fc.tuple(anyHead, textOf(RIGHT_TEXT_MAX)).map(([q, right]): Show => ({ at: "answer", q, right })),
  fc.tuple(anyHead, anyClock, fc.boolean(), fc.boolean()).map(([q, clock, paused, tiebreak]): Show => ({ at: "task", q, clock, ...(paused ? { paused: true as const } : {}), ...(tiebreak ? { tiebreak: true as const } : {}) })),
  fc.tuple(anyRound, anyStandings, maybe(anyRound)).map(([round, teams, next]): Show => ({ at: "score", round, teams, ...(next === undefined ? {} : { next }) })),
  fc.tuple(maybe(anyRound), anyStandings, maybe(anyRound)).map(([round, teams, next]): Show => ({ at: "board", ...(round === undefined ? {} : { round }), teams, ...(next === undefined ? {} : { next }) })),
  anyClock.map((clock): Show => ({ at: "break", clock })),
  fc.constant({ at: "black" as const }),
  anyStandings.map((teams): Show => ({ at: "tiebreak", teams })),
  fc.constant({ at: "end" as const }),
  anyStandings.map((teams): Show => ({ at: "end", teams })),
);

/** What a lock froze: one question's answers, and the others' on show. */
const anyScreenFrozen: fc.Arbitrary<FrozenSet> = othersOf(fc.record({ q: anyId, by: bySeat(anyGiven) }), (frozen) => frozen.q).map(([first, more]) => ({ ...first, ...(more.length === 0 ? {} : { more }) }));

/** A declared round's whole sheet, each answer with its running number. */
const anySheetFrozen: fc.Arbitrary<FrozenSet> = fc
  .record({ sets: fc.uniqueArray(fc.record({ q: anyId, by: bySeat(anyGiven), at: bySeat(anyCount) }), { minLength: 1, maxLength: 8, selector: (frozen) => frozen.q }), round: anyId, last: fc.boolean() })
  .map(({ sets: [first = { q: "q", by: {}, at: {} }, ...more], round, last }) => ({ ...first, ...(more.length === 0 ? {} : { more }), round, ...(last ? { last: true as const } : {}) }));

const anyFrozen: fc.Arbitrary<FrozenSet> = fc.oneof(anyScreenFrozen, anySheetFrozen);

/** What the quizmaster's device says it holds: each question once. */
const anyReceipt: fc.Arbitrary<Receipt> = fc.record({ round: anyId, have: fc.uniqueArray(fc.record({ q: anyId, n: anyCount }), { maxLength: 10, selector: (held) => held.q }) });

const anyOwn = fc.record({ q: anyId, given: fc.option(anyGiven, { nil: null }), final: fc.boolean(), n: anyCount }, { requiredKeys: ["q", "given", "final"] });

export const anyResult: fc.Arbitrary<Result> = fc.record(
  {
    q: anyId,
    right: textOf(RIGHT_TEXT_MAX),
    own: fc.option(anyGiven, { nil: null }),
    mark: fc.constantFrom("right", "wrong", "wait"),
    points: fc.option(fc.double({ noNaN: true, noDefaultInfinity: true }).map(noMinusZero), { nil: null }),
    no: fc.integer({ min: 1, max: QUESTION_NUMBER_MAX }),
    text: textOf(RESULT_TEXT_MAX),
  },
  { requiredKeys: ["q", "right", "own", "mark", "points"] },
);

const anyHostPicture: fc.Arbitrary<HostPicture> = fc.record(
  {
    v: anyCount,
    state: anyState,
    hostN: anyCount,
    now: anyMoment,
    seats: fc.array(fc.record({ seat: anySeat, name: anyName, hero: anyHero, state: fc.constantFrom("in", "away") }), { maxLength: MAX_SEATS }),
    open: fc.record({ q: anyId, ends: fc.option(anyMoment, { nil: null }), answered: fc.array(anySeat, { maxLength: MAX_SEATS }), round: anyId }, { requiredKeys: ["q", "ends", "answered"] }),
    frozen: anyFrozen,
    sheet: fc.constant(true as const),
  },
  { requiredKeys: ["v", "state", "hostN", "now", "seats"] },
);

const anyPhonePicture: fc.Arbitrary<PhonePicture> = fc.record(
  {
    v: anyCount,
    state: anyState,
    now: anyMoment,
    lang: fc.constantFrom(...ONLINE_LANGUAGES),
    name: anyName,
    hero: anyHero,
    n: anyCount,
    show: anyShow,
    ends: fc.option(anyMoment, { nil: null }),
    own: anyOwn,
    ownMore: fc.array(anyOwn, { minLength: 1, maxLength: ASKS_MAX - 1 }),
    sheet: fc.record({ round: anyId, shut: fc.constant(true as const), own: fc.array(anyOwn, { maxLength: 8 }) }, { requiredKeys: ["round", "own"] }),
  },
  { requiredKeys: ["v", "state", "now", "lang", "name", "hero", "n", "show", "ends"] },
);

export const anyHostUp: fc.Arbitrary<HostUp> = fc.oneof(
  fc.record({ t: fc.constant("host" as const), key: anySecret }),
  fc.record({ t: fc.constant("show" as const), n: anyCount, show: anyShow }),
  fc.record({ t: fc.constant("lock" as const), n: anyCount, q: anyId, last: fc.constant(true as const) }, { requiredKeys: ["t", "n", "q"] }),
  fc.record({ t: fc.constant("receipt" as const), n: anyCount, to: bySeat(anyReceipt) }),
  fc.record({ t: fc.constant("result" as const), n: anyCount, to: bySeat(anyResult) }),
  fc.record({ t: fc.constant("seat" as const), n: anyCount, seat: anySeat, name: anyName, remove: fc.constant(true as const) }, { requiredKeys: ["t", "n", "seat"] }),
  fc.record({ t: fc.constant("end" as const), n: anyCount }),
  fc.record({ t: fc.constant("close" as const), n: anyCount }),
);

export const anyHostDown: fc.Arbitrary<HostDown> = fc.oneof(
  fc.record({ t: fc.constant("room" as const), picture: anyHostPicture }),
  fc.record({ t: fc.constant("ack" as const), n: anyCount }),
  fc.record({ t: fc.constant("seat" as const), seat: anySeat, name: anyName, hero: anyHero, state: fc.constantFrom("in", "away", "gone") }),
  fc.record({ t: fc.constant("answered" as const), q: anyId, seat: anySeat }),
  anyFrozen.map((frozen): HostDown => ({ t: "answers", ...frozen })),
  fc.record({ t: fc.constant("bye" as const), why: fc.constantFrom("expired", "replaced", "version") }),
);

export const anyPhoneUp: fc.Arbitrary<PhoneUp> = fc.oneof(
  fc.constant({ t: "look" as const }),
  fc.record({ t: fc.constant("join" as const), name: anyName, hero: anyHero }),
  fc.record({ t: fc.constant("back" as const), seat: anySeat, token: anySecret, n: anyCount }),
  fc.record({ t: fc.constant("edit" as const), name: anyName, hero: anyHero }),
  fc.record({ t: fc.constant("answer" as const), q: anyId, n: anyCount, given: fc.option(anyGiven, { nil: null }) }),
  fc.constant({ t: "leave" as const }),
);

export const anyPhoneDown: fc.Arbitrary<PhoneDown> = fc.oneof(
  fc.record({ t: fc.constant("lobby" as const), lang: fc.constantFrom(...ONLINE_LANGUAGES), taken: fc.array(anyHero, { maxLength: MAX_SEATS }), state: anyState }),
  fc.record({ t: fc.constant("joined" as const), seat: anySeat, token: anySecret, picture: anyPhonePicture }),
  fc.record({ t: fc.constant("picture" as const), picture: anyPhonePicture }),
  fc.record({ t: fc.constant("saved" as const), q: anyId, n: anyCount }),
  fc.record({ t: fc.constant("refused" as const), q: anyId, n: anyCount, why: fc.constantFrom("late", "shape", "size") }),
  fc.record({ t: fc.constant("result" as const), result: anyResult }),
  fc.record({ t: fc.constant("receipt" as const), receipt: anyReceipt }),
  fc.record({ t: fc.constant("bye" as const), why: fc.constantFrom("none", "removed", "ended", "expired", "replaced", "version", "busy") }),
);
