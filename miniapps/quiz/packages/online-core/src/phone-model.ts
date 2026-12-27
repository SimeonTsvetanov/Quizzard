// The phone's side of a room as a pure reducer (docs/online/ARCHITECTURE.md §4 "Three answer states", "Running
// numbers"; SPEC B4): what the room said and what the team did in, the new model and the frames to send out — one answer
// state per question on show (phone-answers.ts). The phone page (ON-06) draws it and owns the socket; the countdown reads
// the page's own monotonic clock, never the wall.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { type Asked, type PhoneAnswer, type PhoneAnswerView, type Sending, answerView, askedOf, changeAnswer, earlierOn, picturedAnswers, questionsOn } from "./phone-answers.ts";
import { type PhoneSheet, sheetConfirmed, sheetLate, sheetPictured, sheetReceived } from "./phone-sheet.ts";
import { type PhoneDown, type PhonePicture, type PhoneQuestion, type PhoneUp, PROTOCOL, type Received, type Result, type Seat, SPOKEN_VERSIONS } from "./protocol.ts";

export type { Asked, PhoneAnswer, PhoneAnswerView, Sending };

/** Where the phone's link is: no socket, asking, joining, coming back, in the room, or told to go. */
export type PhoneLink = "off" | "looking" | "joining" | "back" | "on" | "gone";

/** Everything the phone page draws. */
export interface PhoneModel {
  readonly link: PhoneLink;
  /** The protocol version this phone speaks: its own, or the room's when that is older (SPEC B5). */
  readonly speak: number;
  readonly seat: Seat | null;
  readonly token: string | null;
  readonly lobby: Extract<PhoneDown, { t: "lobby" }> | null;
  /**
   * The hero this phone asked for in its last `join`: while joining, a lobby is the room's refusal only when its `taken`
   * holds it — else it answers an earlier `look`.
   */
  readonly wanted: string | null;
  readonly picture: PhonePicture | null;
  /** The page's monotonic clock when the picture came. */
  readonly at: number;
  /** The last running number this phone used. */
  readonly n: number;
  /**
   * The team's answer to each question on show while the room is open or locked on them, in the show's order: its `q`
   * first, then its `more` (a Golden pyramid's); none otherwise.
   */
  readonly answers: readonly PhoneAnswer[];
  /** The same for the declared round's questions shown before (the show's `earlier`, by their number); none otherwise. */
  readonly earlier: readonly PhoneAnswer[];
  /** The declared round's answer sheet, until the next round opens; `null` when the host keeps no sheet. */
  readonly sheet: PhoneSheet | null;
  /**
   * Answers sent on this socket and not yet saved or refused, oldest first — of any question: the room may apply one
   * after the question was locked and opened again, and then holds it for the new opening.
   */
  readonly sending: readonly Sending[];
  /** The questions the room showed last, kept while it waits: those the results after the reveal belong to. */
  readonly asked: readonly Asked[];
  /**
   * The results the room relayed in this round, one per question, the newest: the reveal of a question and the round's
   * points screen read them (Moni 2026-12-16). A round's opening, the lobby or the end clears them.
   */
  readonly results: readonly Result[];
  /** The questions the room showed in this round, newest last: the round's points screen writes the team's answers with them. */
  readonly seen: readonly PhoneQuestion[];
  readonly bye: Extract<PhoneDown, { t: "bye" }>["why"] | null;
}

/** What happens on the phone: the socket opens or closes, the team acts, or a frame arrives. */
export type PhoneInput =
  | { readonly type: "connect" }
  | { readonly type: "drop" }
  | { readonly type: "join"; readonly name: string; readonly hero: string }
  /** An answer to question `q` on show or an earlier one of its round (left out: the show's own `q`); `null` clears it. */
  | { readonly type: "answer"; readonly q?: string; readonly given: Given | null }
  | { readonly type: "edit"; readonly name: string; readonly hero: string }
  | { readonly type: "leave" }
  | { readonly type: "down"; readonly frame: Received<PhoneDown> };

/** A phone step's result: the new model and what to send, in order. */
export interface PhoneStepped {
  readonly model: PhoneModel;
  readonly send: readonly PhoneUp[];
}

/**
 * Returns a phone that is not in a room yet, or one that kept its seat and token (`quizzard:v1:join`).
 * @param kept - the seat and token kept on the phone
 */
export function phoneStart(kept: { readonly seat: Seat; readonly token: string } | null = null): PhoneModel {
  return { link: "off", speak: PROTOCOL, seat: kept?.seat ?? null, token: kept?.token ?? null, lobby: null, wanted: null, picture: null, at: 0, n: 0, answers: [], earlier: [], sheet: null, sending: [], asked: [], results: [], seen: [], bye: null };
}

const stay = (model: PhoneModel): PhoneStepped => ({ model, send: [] });

/** The shows that start the phone afresh: the questions asked and their results before them are forgotten. */
const FRESH_SHOWS: readonly PhonePicture["show"]["at"][] = ["lobby", "round", "end"];

/** The most results (and questions seen) a phone keeps: more than any round asks (a round has at most 50 questions). */
const RESULTS_KEPT = 64;

/**
 * Applies one input to the phone's model.
 * @param model - the model
 * @param input - what happened
 * @param local - the page's monotonic clock, in ms (for the countdown only)
 */
export function phoneModel(model: PhoneModel, input: PhoneInput, local: number): PhoneStepped {
  // Because a phone told to go (or that left) is out of the room: what still arrives on its old socket changes nothing.
  if (model.link === "gone") return stay(model);
  switch (input.type) {
    case "connect":
      if (model.seat !== null && model.token !== null) return { model: { ...model, link: "back" }, send: [{ t: "back", seat: model.seat, token: model.token, n: model.n }] };
      return { model: { ...model, link: "looking" }, send: [{ t: "look" }] };
    case "drop":
      return stay({ ...model, link: "off" });
    case "join":
      return model.link === "looking" ? { model: { ...model, link: "joining", wanted: input.hero }, send: [{ t: "join", name: input.name, hero: input.hero }] } : stay(model);
    case "answer":
      return typed(model, input.q ?? model.answers[0]?.q, input.given);
    case "edit":
      return model.link === "on" ? { model, send: [{ t: "edit", name: input.name, hero: input.hero }] } : stay(model);
    case "leave":
      // Only on a live link: a leave that cannot reach the room would leave the seat taken there.
      return model.link === "on" ? { model: { ...model, link: "gone", seat: null, token: null }, send: [{ t: "leave" }] } : stay(model);
    case "down":
      return heard(model, input.frame, local);
  }
}

/** The model with the answer to one question changed, on the screen or an earlier one. */
function withAnswer(model: PhoneModel, q: string, change: (answer: PhoneAnswer) => PhoneAnswer): PhoneModel {
  return { ...model, answers: changeAnswer(model.answers, q, change), earlier: changeAnswer(model.earlier, q, change) };
}

/** Whether the room takes answers as far as the phone knows: while it is open, and a round's open sheet between two questions too. */
function isTaking(picture: PhonePicture | null): boolean {
  return picture?.state === "open" || (picture?.state === "locked" && picture.sheet !== undefined && picture.sheet.shut !== true);
}

/** What a pad still held when the round's sheet was shut: kept as a change that came too late, never dropped unsaid. */
function typedLate(model: PhoneModel, q: string | undefined, given: Given | null): PhoneModel {
  const { sheet } = model;
  const isOfRound = sheet?.shut === true && q !== undefined && sheet.questions.some((question) => question.id === q);
  const counts = sheet?.confirmed.find((answer) => answer.q === q)?.given ?? null;
  return isOfRound && JSON.stringify(counts) !== JSON.stringify(given) ? { ...model, sheet: sheetLate(sheet, { q, given }) } : model;
}

/** A typed answer to question `q`: numbered and sent at once when the link is on; kept to send after `back` when it is not. */
function typed(model: PhoneModel, q: string | undefined, given: Given | null): PhoneStepped {
  const answer = q === undefined ? null : phoneAnswerOf(model, q);
  if (answer === null || answer.final || !isTaking(model.picture)) return stay(typedLate(model, q, given));
  const n = model.n + 1;
  const next: PhoneModel = { ...withAnswer(model, answer.q, (each) => ({ ...each, refused: null })), n, sending: [...model.sending, { q: answer.q, n, given }] };
  return { model: next, send: model.link === "on" ? [{ t: "answer", q: answer.q, n, given }] : [] };
}

/** A frame from the room. */
function heard(model: PhoneModel, frame: Received<PhoneDown>, local: number): PhoneStepped {
  const { message } = frame;
  switch (message.t) {
    case "lobby": {
      // The room refuses a taken hero with its lobby; a lobby without that hero taken answers a `look` sent before.
      const isRefusal = model.link === "joining" && model.wanted !== null && message.taken.includes(model.wanted);
      return stay({ ...model, lobby: message, link: isRefusal ? "looking" : model.link });
    }
    case "joined":
      return pictured({ ...model, seat: message.seat, token: message.token, n: 0, answers: [], earlier: [], sheet: null, sending: [] }, message.picture, local);
    case "picture":
      return pictured(model, message.picture, local);
    case "saved":
      return stay(confirmed(model, message.q, message.n));
    case "refused":
      return stay(refusedOne(model, message));
    case "result":
      return stay({ ...model, results: [...model.results.filter((result) => result.q !== message.result.q), message.result].slice(-RESULTS_KEPT) });
    case "receipt":
      return stay({ ...model, sheet: sheetReceived(model.sheet, message.receipt) });
    case "bye":
      return stay(farewell(model, message.why, frame.v));
  }
}

/** The model once the room saved running number `n` of question `q`: that answer is saved, the older ones are passed. */
function confirmed(model: PhoneModel, q: string, n: number): PhoneModel {
  const sent = model.sending.find((sending) => sending.n === n);
  const next = { ...model, sending: model.sending.filter((later) => later.n > n) };
  if (sent === undefined) return next;
  const { given } = sent;
  // A refusal of an older change is past once a newer one is saved (a late one stays: it made the answer final).
  const saved = withAnswer(next, q, (answer) => ({ ...answer, saved: { given }, refused: answer.refused === "late" ? "late" : null }));
  return { ...saved, sheet: sheetConfirmed(saved.sheet, { q, n, given }) };
}

/**
 * The model once the room refused running number `n` of question `q`. Late means the room takes no answer on this
 * screen any more: every answer on show is final then, and the refused change is kept beside the saved one (P5b). With a
 * clock that is only shown, late says nothing about the other questions: the room's picture says when the sheet is shut.
 */
function refusedOne(model: PhoneModel, message: Extract<PhoneDown, { t: "refused" }>): PhoneModel {
  const refused = model.sending.find((sent) => sent.n === message.n);
  const sending = model.sending.filter((sent) => sent.n > message.n);
  const isLate = message.why === "late";
  const show = model.picture?.show;
  const endsAll = isLate && !(show?.at === "question" && show.soft === true) && model.answers.some((answer) => answer.q === message.q);
  const next = withAnswer({ ...model, sending }, message.q, (answer) => ({
    ...answer, refused: message.why, late: isLate && refused !== undefined ? { given: refused.given } : answer.late,
  }));
  const sheet = isLate && refused !== undefined ? sheetLate(next.sheet, { q: message.q, given: refused.given }) : next.sheet;
  return { ...next, sheet, answers: endsAll ? next.answers.map((answer) => ({ ...answer, final: true })) : next.answers };
}

/** A `bye`: the phone leaves the room — except a `version` it can speak, after which it connects again in it. */
function farewell(model: PhoneModel, why: NonNullable<PhoneModel["bye"]>, v: number): PhoneModel {
  if (why === "version" && v !== model.speak && SPOKEN_VERSIONS.includes(v)) return { ...model, link: "off", speak: v };
  const keeps = why === "version" || why === "busy";
  return { ...model, link: "gone", bye: why, seat: keeps ? model.seat : null, token: keeps ? model.token : null };
}

/** The answers lost with the old socket: for each question on their way the newest one above the picture's `n`, by number. */
function lostWithSocket(model: PhoneModel, picture: PhonePicture): readonly Sending[] {
  const lost = model.sending.filter((sent) => sent.n > picture.n);
  return lost.filter((sent) => !lost.some((later) => later.q === sent.q && later.n > sent.n));
}

/**
 * A whole picture: it replaces what the phone knew. On a live socket the answers on their way stay on their way; after
 * `back` they were lost with the old socket, and for each question still taken the newest answer above the picture's `n`
 * is sent again, in the order of their running numbers — of a round whose sheet was shut meanwhile, they came too late.
 */
function pictured(model: PhoneModel, picture: PhonePicture, local: number): PhoneStepped {
  const { answers, earlier } = picturedAnswers(picture, model);
  const isFresh = FRESH_SHOWS.includes(picture.show.at);
  // A round's opening (and the lobby, the end) starts afresh: the questions and results before belong to the past.
  const asked = isFresh ? [] : askedOf(picture.show, answers, model);
  const results = isFresh ? [] : model.results;
  const shown = [...earlierOn(picture.show), ...questionsOn(picture.show)];
  const sheet = sheetPictured(model.sheet, picture);
  const seen = isFresh ? [] : [...model.seen.filter((question) => !shown.some((each) => each.id === question.id)), ...shown].slice(-RESULTS_KEPT);
  const next: PhoneModel = { ...model, link: "on", picture, at: local, n: Math.max(model.n, picture.n), answers, earlier, sheet, asked, results, seen };
  if (model.link !== "back") return { model: next, send: [] };
  const lost = lostWithSocket(model, picture);
  const again = lost.filter((sent) => isTaking(picture) && [...answers, ...earlier].some((answer) => answer.q === sent.q && !answer.final));
  const tooLate = sheet?.shut === true && model.sheet?.round === sheet.round ? lost : [];
  return { model: { ...next, sheet: tooLate.reduce(sheetLate, sheet), sending: again }, send: again.map(({ q, n, given }) => ({ t: "answer", q, n, given })) };
}

/**
 * Returns the team's answer to a question on show, or to an earlier one of its round.
 * @param model - the model
 * @param q - the question; left out = the show's own `q`
 * @returns `null` when the room does not ask that question now
 */
export function phoneAnswerOf(model: PhoneModel, q?: string): PhoneAnswer | null {
  const id = q ?? model.answers[0]?.q;
  return [...model.answers, ...model.earlier].find((answer) => answer.q === id) ?? null;
}

/**
 * Returns how the team's answer to a question looks: the newest answer on its way ("sending"), else the confirmed one
 * ("saved"); once final, the confirmed one counts. The page shows "final" too when {@link phoneLeftMs} reaches 0.
 * @param model - the model
 * @param q - the question; left out = the show's own `q`
 * @returns `null` when the room does not ask that question now or nothing was answered
 */
export function phoneAnswerView(model: PhoneModel, q?: string): PhoneAnswerView | null {
  const answer = phoneAnswerOf(model, q);
  return answer === null ? null : answerView(answer, model.sending);
}

/**
 * Returns what is left of the question's time: `ends − now` of the picture, less the time since it came, by the
 * page's own monotonic clock — never its wall clock (SPEC O5).
 * @param model - the model
 * @param local - the page's monotonic clock, in ms
 * @returns `null` with no running clock
 */
export function phoneLeftMs(model: PhoneModel, local: number): number | null {
  const { picture } = model;
  if (picture?.ends == null || picture.state !== "open") return null;
  return Math.max(0, picture.ends - picture.now - (local - model.at));
}
