// A round's answer sheet in the room (docs/online/EARLIER-ANSWERS.md): when the host's show declares its round, every
// question of the round shown so far takes answers until a `lock` with `last` shuts the sheet. A seat's answer to a
// question is the one with the highest running number of three places — its socket, its row (written when the socket
// closed) and the row's `frozen`, where every lock gathers the whole sheet — so nothing has to be pruned at a lock and
// an older version can never win. A show without a round never reaches this file. Reads only; parts of `roomStep`.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { PHONE_DOWN_MAX_BYTES, ROUND_QUESTIONS_MAX, utf8Length } from "./limits.ts";
import type { FrozenQuestion, FrozenSet, OwnAnswer, PhonePicture, PhoneQuestion, Seat, Show, SheetPicture } from "./protocol.ts";
import type { HeldAnswer, RoomRow } from "./room-data.ts";

/** One question's answers by seat, as the row's `frozen` holds them. */
type Ledger = ReadonlyMap<string, FrozenQuestion>;

/**
 * Returns the round a show declares; `null` for any other show.
 * @param show - what the room shows
 */
export function declaredRound(show: Show): string | null {
  return show.at === "question" ? (show.round ?? null) : null;
}

/**
 * Returns the round whose sheet the host shut last; `null` when the last lock shut none.
 * @param row - the room's row
 */
export function shutRound(row: Pick<RoomRow, "frozen">): string | null {
  return row.frozen?.last === true ? (row.frozen.round ?? null) : null;
}

/**
 * Tells whether the declared round's sheet takes answers: a question of it is on show — also in the moment between a
 * lock and the next show — and the sheet is not shut.
 * @param row - the room's row
 */
export function isSheetOpen(row: RoomRow): boolean {
  const round = declaredRound(row.show);
  return round !== null && (row.state === "open" || row.state === "locked") && shutRound(row) !== round;
}

/**
 * Returns the questions a show takes answers to: the screen's, then the round's earlier ones.
 * @param show - what the room shows
 */
export function takenQuestions(show: Show): readonly PhoneQuestion[] {
  return show.at === "question" ? [show.q, ...(show.more ?? []), ...(show.earlier ?? [])] : [];
}

/** What the row holds frozen, by question. */
function ledgerOf(row: RoomRow): Ledger {
  const { frozen } = row;
  return new Map(frozen?.round === undefined ? [] : [...(frozen.more ?? []), frozen].map((each) => [each.q, each]));
}

/** A seat's answer to a question as the row holds it frozen; `null` = none. */
function gathered(row: RoomRow, ledger: Ledger, seat: Seat, q: string): HeldAnswer | null {
  const question = ledger.get(q);
  const n = question?.at?.[seat];
  return question === undefined || n === undefined ? null : { opening: row.opening, q, n, given: question.by[seat] ?? null };
}

/**
 * Returns a seat's highest running number in the sheet the row holds; 0 with none. After a lock the socket's own copy of
 * an answer is worth nothing more, so a seat whose socket and row are gone back must still number on from here.
 * @param row - the room's row
 * @param seat - the seat
 */
export function gatheredN(row: RoomRow, seat: Seat): number {
  return Math.max(0, ...[...ledgerOf(row).values()].map((question) => question.at?.[seat] ?? 0));
}

/** What a seat holds outside the row's sheet: its socket's answers and those written when a socket closed. */
type Loose = readonly HeldAnswer[];

/** The newest answer of a list to a question of this opening; `null` = none. */
function newest(list: Loose, opening: number, q: string): HeldAnswer | null {
  return list.reduce<HeldAnswer | null>((best, held) => (held.opening === opening && held.q === q && held.n > (best?.n ?? -1) ? held : best), null);
}

/**
 * Returns a seat's answer to a question of the declared round: the highest running number wherever it is held.
 * @param row - the room's row
 * @param seat - the seat
 * @param loose - the seat's answers in its socket and in its row
 * @param q - the question
 */
export function sheetAnswer(row: RoomRow, seat: Seat, loose: Loose, q: string): HeldAnswer | null {
  const frozen = gathered(row, ledgerOf(row), seat, q);
  const own = newest(loose, row.opening, q);
  return own !== null && own.n > (frozen?.n ?? -1) ? own : frozen;
}

/**
 * Returns a seat's answers that no lock has gathered yet, one per question: what must be written to its row when its
 * socket closes, and what its socket still has to carry.
 * @param row - the room's row
 * @param seat - the seat
 * @param loose - the seat's answers in its socket and in its row
 */
export function ungathered(row: RoomRow, seat: Seat, loose: Loose): readonly HeldAnswer[] {
  const ledger = ledgerOf(row);
  return [...new Set(loose.map((held) => held.q))].flatMap((q) => {
    const own = newest(loose, row.opening, q);
    return own !== null && own.n > (gathered(row, ledger, seat, q)?.n ?? -1) ? [own] : [];
  });
}

/** The sheet's questions known to the row, the oldest first: those the show left behind, its earlier ones, the screen's. */
function sheetQuestions(row: RoomRow): readonly string[] {
  const { show } = row;
  const onScreen = show.at === "question" ? [show.q, ...(show.more ?? [])] : [];
  const taken = [...(show.at === "question" ? (show.earlier ?? []) : []), ...onScreen].map((question) => question.id);
  return [...[...ledgerOf(row).keys()].filter((q) => !taken.includes(q)), ...taken].slice(-ROUND_QUESTIONS_MAX);
}

/**
 * Returns the declared round's whole sheet as a lock of `q` freezes it: every question shown so far, each seat's answer
 * in play with its running number — a cleared one as a number without an answer.
 * @param row - the room's row
 * @param round - the round the show declares
 * @param seats - the seats in play, each with its answers in its socket and in its row
 * @param lock - the question locked and whether the sheet is shut
 */
export function gatheredSheet(row: RoomRow, round: string, seats: readonly { readonly seat: Seat; readonly loose: Loose }[], lock: { readonly q: string; readonly last?: true }): FrozenSet {
  const freeze = (q: string): FrozenQuestion => {
    const by: Record<Seat, Given> = {};
    const at: Record<Seat, number> = {};
    for (const { seat, loose } of seats) {
      const held = sheetAnswer(row, seat, loose, q);
      if (held === null) continue;
      at[seat] = held.n;
      if (held.given !== null) by[seat] = held.given;
    }
    return { q, by, at };
  };
  const more = sheetQuestions(row).filter((q) => q !== lock.q).map(freeze);
  return { ...freeze(lock.q), ...(more.length === 0 ? {} : { more }), round, ...(lock.last === true ? { last: true as const } : {}) };
}

/** Whether the declared round takes no more changes: its sheet is shut, or its clock is the room's and has run out. */
function isPast(row: RoomRow, now: number): boolean {
  const isSoft = row.show.at === "question" && row.show.soft === true;
  return !isSheetOpen(row) || (!isSoft && row.ends !== null && now > row.ends);
}

/**
 * Returns a seat's own answer in the declared round as its phone sees it; `undefined` for none.
 * @param row - the room's row
 * @param seat - the seat
 * @param loose - the seat's answers in its socket and in its row
 * @param q - the question
 * @param now - the room's clock
 */
export function sheetOwn(row: RoomRow, seat: Seat, loose: Loose, q: string, now: number): OwnAnswer | undefined {
  const held = sheetAnswer(row, seat, loose, q);
  const final = isPast(row, now);
  if (held !== null) return { q, given: held.given, final, n: held.n };
  return final ? { q, given: null, final } : undefined;
}

/** The shows that begin something new: the round before them is not the phone's any more. */
const FRESH_SHOWS: readonly Show["at"][] = ["lobby", "round", "end"];

/**
 * Returns the round's sheet for one seat's picture: while a question of it is on show, and once it is shut until the
 * host opens the next round; `null` otherwise. It lists the seat's answers to the questions that are not on the screen.
 * @param row - the room's row
 * @param seat - the seat
 * @param loose - the seat's answers in its socket and in its row
 * @param now - the room's clock
 */
export function sheetPicture(row: RoomRow, seat: Seat, loose: Loose, now: number): SheetPicture | null {
  const shut = shutRound(row);
  const isAfter = row.show.at !== "question" && !FRESH_SHOWS.includes(row.show.at);
  const round = declaredRound(row.show) ?? (isAfter ? shut : null);
  if (round === null) return null;
  const onScreen = row.show.at === "question" ? [row.show.q.id, ...(row.show.more ?? []).map((question) => question.id)] : [];
  const own = sheetQuestions(row).filter((q) => !onScreen.includes(q)).flatMap((q) => {
    const held = sheetAnswer(row, seat, loose, q);
    return held === null ? [] : [{ q, given: held.given, final: isPast(row, now), n: held.n }];
  });
  return { round, ...(round === shut ? { shut: true as const } : {}), own };
}

/** Room left for the envelope of the frame that carries a picture (`joined` with its token). */
const ENVELOPE_BYTES = 256;

/** The picture without one question that is not on the screen, nor the seat's answer to it. */
function withoutQuestion(picture: PhonePicture, sheet: SheetPicture, q: string): PhonePicture {
  const cut: PhonePicture = { ...picture, sheet: { ...sheet, own: sheet.own.filter((own) => own.q !== q) } };
  if (picture.show.at !== "question" || picture.show.earlier === undefined) return cut;
  const { earlier, ...show } = picture.show;
  const kept = earlier.filter((question) => question.id !== q);
  return { ...cut, show: kept.length === 0 ? show : { ...show, earlier: kept } };
}

/**
 * Returns a phone's picture that fits {@link PHONE_DOWN_MAX_BYTES}: while it does not, the round's oldest question that
 * is not on the screen is left out, with the seat's answer to it. The room keeps that answer and the host gets it; the
 * phone just cannot change it. Only two dozen answers near the length limit come to that.
 * @param picture - the picture
 */
export function fitPicture(picture: PhonePicture): PhonePicture {
  let fit = picture;
  while (fit.sheet !== undefined && utf8Length(JSON.stringify(fit)) > PHONE_DOWN_MAX_BYTES - ENVELOPE_BYTES) {
    const earlier = fit.show.at === "question" ? (fit.show.earlier ?? []).map((question) => question.id) : [];
    const oldest = fit.sheet.own.find((own) => !earlier.includes(own.q))?.q ?? earlier[0];
    if (oldest === undefined) return fit;
    fit = withoutQuestion(fit, fit.sheet, oldest);
  }
  return fit;
}
