// The phone's side of a room as a pure reducer (docs/online/ARCHITECTURE.md §4 "Three answer states", "Running
// numbers"; SPEC B4): what the room said and what the team did in, the new model and the frames to send out. The
// phone page (ON-06) draws it and owns the socket; the countdown reads the page's own monotonic clock, never the wall.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { type PhoneDown, type PhonePicture, type PhoneQuestion, type PhoneUp, PROTOCOL, type Received, type Result, type Seat, SPOKEN_VERSIONS } from "./protocol.ts";

/** Where the phone's link is: no socket, asking, joining, coming back, in the room, or told to go. */
export type PhoneLink = "off" | "looking" | "joining" | "back" | "on" | "gone";

/** An answer sent and not yet answered by the room. */
export interface Sending {
  readonly q: string;
  readonly n: number;
  readonly given: Given | null;
}

/** The team's answer to the question on show. */
export interface PhoneAnswer {
  readonly q: string;
  /** The answer the room confirmed last (`null`: none yet). */
  readonly saved: { readonly given: Given | null } | null;
  /** The room is locked, its deadline passed, or it refused an answer as late: the saved answer counts. */
  readonly final: boolean;
  /** Why the room refused the last answer it refused. */
  readonly refused: Extract<PhoneDown, { t: "refused" }>["why"] | null;
  /** The change the room refused as late, when it did (P5b: "did not arrive in time"); the saved answer counts. */
  readonly late: { readonly given: Given | null } | null;
}

/** Everything the phone page draws. */
export interface PhoneModel {
  readonly link: PhoneLink;
  /** The protocol version this phone speaks: its own, or the room's when that is older (SPEC B5). */
  readonly speak: number;
  readonly seat: Seat | null;
  readonly token: string | null;
  readonly lobby: Extract<PhoneDown, { t: "lobby" }> | null;
  readonly picture: PhonePicture | null;
  /** The page's monotonic clock when the picture came. */
  readonly at: number;
  /** The last running number this phone used. */
  readonly n: number;
  readonly answer: PhoneAnswer | null;
  /**
   * Answers sent on this socket and not yet saved or refused, oldest first — of any question: the room may apply one
   * after the question was locked and opened again, and then holds it for the new opening.
   */
  readonly sending: readonly Sending[];
  /** The last question the room showed, kept while it waits: the one a result after the reveal belongs to. */
  readonly asked: PhoneQuestion | null;
  /** The last result the room relayed since that question was shown (a new question clears it). */
  readonly result: Result | null;
  readonly bye: Extract<PhoneDown, { t: "bye" }>["why"] | null;
}

/** What happens on the phone: the socket opens or closes, the team acts, or a frame arrives. */
export type PhoneInput =
  | { readonly type: "connect" }
  | { readonly type: "drop" }
  | { readonly type: "join"; readonly name: string; readonly hero: string }
  | { readonly type: "answer"; readonly given: Given | null }
  | { readonly type: "edit"; readonly name: string; readonly hero: string }
  | { readonly type: "leave" }
  | { readonly type: "down"; readonly frame: Received<PhoneDown> };

/** A phone step's result: the new model and what to send, in order. */
export interface PhoneStepped {
  readonly model: PhoneModel;
  readonly send: readonly PhoneUp[];
}

/** How the answer looks on the phone (ARCHITECTURE §4): sending, saved, or final. */
export interface PhoneAnswerView {
  readonly given: Given | null;
  readonly state: "sending" | "saved" | "final";
}

/**
 * Returns a phone that is not in a room yet, or one that kept its seat and token (`quizzard:v1:join`).
 * @param kept - the seat and token kept on the phone
 */
export function phoneStart(kept: { readonly seat: Seat; readonly token: string } | null = null): PhoneModel {
  return { link: "off", speak: PROTOCOL, seat: kept?.seat ?? null, token: kept?.token ?? null, lobby: null, picture: null, at: 0, n: 0, answer: null, sending: [], asked: null, result: null, bye: null };
}

const stay = (model: PhoneModel): PhoneStepped => ({ model, send: [] });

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
      return model.link === "looking" ? { model: { ...model, link: "joining" }, send: [{ t: "join", name: input.name, hero: input.hero }] } : stay(model);
    case "answer":
      return typed(model, input.given);
    case "edit":
      return model.link === "on" ? { model, send: [{ t: "edit", name: input.name, hero: input.hero }] } : stay(model);
    case "leave":
      // Only on a live link: a leave that cannot reach the room would leave the seat taken there.
      return model.link === "on" ? { model: { ...model, link: "gone", seat: null, token: null }, send: [{ t: "leave" }] } : stay(model);
    case "down":
      return heard(model, input.frame, local);
  }
}

/** A typed answer: numbered and sent at once when the link is on; kept to send after `back` when it is not. */
function typed(model: PhoneModel, given: Given | null): PhoneStepped {
  const { answer } = model;
  if (answer === null || answer.final || model.picture?.state !== "open") return stay(model);
  const n = model.n + 1;
  const next: PhoneModel = { ...model, n, answer: { ...answer, refused: null }, sending: [...model.sending, { q: answer.q, n, given }] };
  return { model: next, send: model.link === "on" ? [{ t: "answer", q: answer.q, n, given }] : [] };
}

/** A frame from the room. */
function heard(model: PhoneModel, frame: Received<PhoneDown>, local: number): PhoneStepped {
  const { message } = frame;
  switch (message.t) {
    case "lobby":
      return stay({ ...model, lobby: message, link: model.link === "joining" ? "looking" : model.link });
    case "joined":
      return pictured({ ...model, seat: message.seat, token: message.token, n: 0, answer: null, sending: [] }, message.picture, local);
    case "picture":
      return pictured(model, message.picture, local);
    case "saved":
      return stay(confirmed(model, message.q, message.n));
    case "refused": {
      const sending = model.sending.filter((sent) => sent.n > message.n);
      const refused = model.sending.find((sent) => sent.n === message.n);
      const isLate = message.why === "late";
      return stay(withAnswer({ ...model, sending }, message.q, (answer) => ({
        ...answer, final: answer.final || isLate, refused: message.why, late: isLate && refused !== undefined ? { given: refused.given } : answer.late,
      })));
    }
    case "result":
      return stay({ ...model, result: message.result });
    case "bye":
      return stay(farewell(model, message.why, frame.v));
  }
}

/** The model once the room saved running number `n` of question `q`: that answer is saved, the older ones are passed. */
function confirmed(model: PhoneModel, q: string, n: number): PhoneModel {
  const sent = model.sending.find((sending) => sending.n === n);
  const next = { ...model, sending: model.sending.filter((later) => later.n > n) };
  // A refusal of an older change is past once a newer one is saved (a late one stays: it made the answer final).
  return sent === undefined ? next : withAnswer(next, q, (answer) => ({ ...answer, saved: { given: sent.given }, refused: answer.refused === "late" ? "late" : null }));
}

/** The model with its answer to question `q` changed; unchanged when the answer is to another question. */
function withAnswer(model: PhoneModel, q: string, change: (answer: PhoneAnswer) => PhoneAnswer): PhoneModel {
  return model.answer?.q === q ? { ...model, answer: change(model.answer) } : model;
}

/** A `bye`: the phone leaves the room — except a `version` it can speak, after which it connects again in it. */
function farewell(model: PhoneModel, why: NonNullable<PhoneModel["bye"]>, v: number): PhoneModel {
  if (why === "version" && v !== model.speak && SPOKEN_VERSIONS.includes(v)) return { ...model, link: "off", speak: v };
  const keeps = why === "version" || why === "busy";
  return { ...model, link: "gone", bye: why, seat: keeps ? model.seat : null, token: keeps ? model.token : null };
}

/**
 * A whole picture: it replaces what the phone knew. On a live socket the answers on their way stay on their way; after
 * `back` they were lost with the old socket, and the newest one to the open question above the picture's `n` is sent
 * again.
 */
function pictured(model: PhoneModel, picture: PhonePicture, local: number): PhoneStepped {
  const live = picture.state === "open" || picture.state === "locked";
  const q = live && picture.show.at === "question" ? picture.show.q.id : null;
  const before = model.answer?.q === q ? model.answer : null;
  const own = picture.own?.q === q ? picture.own : undefined;
  const passed = picture.ends !== null && picture.now > picture.ends;
  const final = picture.state === "locked" || passed || own?.final === true;
  const answer: PhoneAnswer | null = q === null ? null : { q, saved: own === undefined ? null : { given: own.given }, final, refused: before?.refused ?? null, late: before?.late ?? null };
  const shown = picture.show.at === "question" ? picture.show.q : model.asked;
  // A new question: the result of the one before belongs to the past.
  const result = shown?.id === model.asked?.id ? model.result : null;
  const next: PhoneModel = { ...model, link: "on", picture, at: local, n: Math.max(model.n, picture.n), answer, asked: shown, result };
  if (model.link !== "back") return { model: next, send: [] };
  const last = picture.state === "open" && !final ? model.sending.filter((sent) => sent.q === q && sent.n > picture.n).at(-1) : undefined;
  if (last === undefined) return { model: { ...next, sending: [] }, send: [] };
  return { model: { ...next, sending: [last] }, send: [{ t: "answer", q: last.q, n: last.n, given: last.given }] };
}

/**
 * Returns how the team's answer looks: the newest answer on its way ("sending"), else the confirmed one ("saved");
 * once final, the confirmed one counts. The page shows "final" too when {@link phoneLeftMs} reaches 0.
 * @param model - the model
 * @returns `null` when no question is on show or nothing was answered
 */
export function phoneAnswerView(model: PhoneModel): PhoneAnswerView | null {
  const { answer } = model;
  if (answer === null) return null;
  if (answer.final) return { given: answer.saved?.given ?? null, state: "final" };
  const last = model.sending.filter((sent) => sent.q === answer.q).at(-1);
  if (last !== undefined) return { given: last.given, state: "sending" };
  return answer.saved === null ? null : { given: answer.saved.given, state: "saved" };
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
