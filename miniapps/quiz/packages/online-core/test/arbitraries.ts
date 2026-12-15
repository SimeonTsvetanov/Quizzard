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
  type PhonePicture,
  type PhoneQuestion,
  type PhoneUp,
  QUESTION_NUMBER_MAX,
  QUESTION_TEXT_MAX,
  RIGHT_TEXT_MAX,
  ROOM_LIFETIME_MS,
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

export const anyShow: fc.Arbitrary<Show> = fc.oneof(
  fc.constant({ at: "lobby" as const }),
  fc.constant({ at: "wait" as const }),
  fc.tuple(othersOf(anyQuestion, (question) => question.id), anyClock).map(([[q, more], clock]): Show => ({ at: "question", q, ...(more.length === 0 ? {} : { more }), clock })),
  fc.constant({ at: "end" as const }),
);

/** What a lock froze: one question's answers, and the others' on show. */
const anyFrozen: fc.Arbitrary<FrozenSet> = othersOf(fc.record({ q: anyId, by: bySeat(anyGiven) }), (frozen) => frozen.q).map(([first, more]) => ({ ...first, ...(more.length === 0 ? {} : { more }) }));

const anyOwn = fc.record({ q: anyId, given: fc.option(anyGiven, { nil: null }), final: fc.boolean() });

export const anyResult: fc.Arbitrary<Result> = fc.record({
  q: anyId,
  right: textOf(RIGHT_TEXT_MAX),
  own: fc.option(anyGiven, { nil: null }),
  mark: fc.constantFrom("right", "wrong", "wait"),
  points: fc.option(fc.double({ noNaN: true, noDefaultInfinity: true }).map(noMinusZero), { nil: null }),
});

const anyHostPicture: fc.Arbitrary<HostPicture> = fc.record(
  {
    v: anyCount,
    state: anyState,
    hostN: anyCount,
    now: anyMoment,
    seats: fc.array(fc.record({ seat: anySeat, name: anyName, hero: anyHero, state: fc.constantFrom("in", "away") }), { maxLength: MAX_SEATS }),
    open: fc.record({ q: anyId, ends: fc.option(anyMoment, { nil: null }), answered: fc.array(anySeat, { maxLength: MAX_SEATS }) }),
    frozen: anyFrozen,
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
  },
  { requiredKeys: ["v", "state", "now", "lang", "name", "hero", "n", "show", "ends"] },
);

export const anyHostUp: fc.Arbitrary<HostUp> = fc.oneof(
  fc.record({ t: fc.constant("host" as const), key: anySecret }),
  fc.record({ t: fc.constant("show" as const), n: anyCount, show: anyShow }),
  fc.record({ t: fc.constant("lock" as const), n: anyCount, q: anyId }),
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
  fc.record({ t: fc.constant("bye" as const), why: fc.constantFrom("none", "removed", "ended", "expired", "replaced", "version", "busy") }),
);
