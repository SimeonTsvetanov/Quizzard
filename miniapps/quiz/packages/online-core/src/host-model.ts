// The host's link to its room as a pure reducer (docs/online/ARCHITECTURE.md §4 "Running numbers, whole picture",
// §6): the seats, who answered, the frozen answers and the frames not yet acknowledged. The host package (ON-05) feeds
// it the room's frames and its own moves, and sends what comes out; after a reconnect the room's picture replaces it.
import type { FrozenSet, HostDown, HostPicture, HostSeat, HostUp, Received, RoomState, Seat } from "./protocol.ts";
import { afterShow } from "./room-show.ts";

/** A numbered frame of the host. */
export type HostFrame = Exclude<HostUp, { t: "host" }>;
/** A move of the host, before the model numbers it. */
export type HostIntent =
  | Omit<Extract<HostFrame, { t: "show" }>, "n">
  | Omit<Extract<HostFrame, { t: "lock" }>, "n">
  | Omit<Extract<HostFrame, { t: "result" }>, "n">
  | Omit<Extract<HostFrame, { t: "receipt" }>, "n">
  | Omit<Extract<HostFrame, { t: "seat" }>, "n">
  | Omit<Extract<HostFrame, { t: "end" }>, "n">
  | Omit<Extract<HostFrame, { t: "close" }>, "n">;

/** Where the host's link is: no socket, waiting for the room's picture, in the room, or told to go. */
export type HostLink = "off" | "waiting" | "on" | "gone";

/** What the host's device knows of its room. */
export interface HostModel {
  readonly link: HostLink;
  /** The last frame number used. */
  readonly n: number;
  /** Frames sent and not yet acknowledged, oldest first. */
  readonly outbox: readonly HostFrame[];
  /** `null` until the first picture. */
  readonly state: RoomState | null;
  readonly seats: readonly HostSeat[];
  /** The open question, the round its show declared (none = left out) and the seats that answered it (never what). */
  readonly open: { readonly q: string; readonly answered: readonly Seat[]; readonly round?: string } | null;
  /** The last lock's answers: the open question's, and the other questions' on show (or of the declared round) in `more`. */
  readonly frozen: FrozenSet | null;
  readonly bye: Extract<HostDown, { t: "bye" }>["why"] | null;
}

/** What happens on the host's side: the socket opens (with the key) or closes, a move, or a frame arrives. */
export type HostInput =
  | { readonly type: "connect"; readonly key: string }
  | { readonly type: "drop" }
  | { readonly type: "send"; readonly intent: HostIntent }
  | { readonly type: "down"; readonly frame: Received<HostDown> };

/** A host step's result: the new model and what to send, in order. */
export interface HostStepped {
  readonly model: HostModel;
  readonly send: readonly HostUp[];
}

/** A host that has not reached its room yet (a new room, or a reload with the key from the saved game). */
export const HOST_START: HostModel = { link: "off", n: 0, outbox: [], state: null, seats: [], open: null, frozen: null, bye: null };

const stay = (model: HostModel): HostStepped => ({ model, send: [] });
const bySeat = (a: { readonly seat: Seat }, b: { readonly seat: Seat }): number => a.seat - b.seat;

/**
 * Applies one input to the host's link model.
 * @param model - the model
 * @param input - what happened
 */
export function hostModel(model: HostModel, input: HostInput): HostStepped {
  if (model.link === "gone") return stay(model);
  switch (input.type) {
    case "connect":
      return { model: { ...model, link: "waiting" }, send: [{ t: "host", key: input.key }] };
    case "drop":
      return stay({ ...model, link: "off" });
    case "send": {
      const frame: HostFrame = { ...input.intent, n: model.n + 1 };
      return { model: { ...model, n: frame.n, outbox: [...model.outbox, frame] }, send: model.link === "on" ? [frame] : [] };
    }
    case "down":
      return heard(model, input.frame.message);
  }
}

/** A frame from the room. */
function heard(model: HostModel, message: HostDown): HostStepped {
  switch (message.t) {
    case "room":
      return pictured(model, message.picture);
    case "ack":
      return stay(acked(model, message.n));
    case "seat": {
      const others = model.seats.filter((seat) => seat.seat !== message.seat);
      if (message.state === "gone") return stay({ ...model, seats: others, open: model.open === null ? null : { ...model.open, answered: model.open.answered.filter((seat) => seat !== message.seat) } });
      const seat: HostSeat = { seat: message.seat, name: message.name, hero: message.hero, state: message.state };
      return stay({ ...model, seats: [...others, seat].sort(bySeat) });
    }
    case "answered": {
      const { open } = model;
      if (open?.q !== message.q || open.answered.includes(message.seat)) return stay(model);
      return stay({ ...model, open: { ...open, answered: [...open.answered, message.seat].sort((a, b) => a - b) } });
    }
    case "answers": {
      const locks = model.state === "open" && model.open?.q === message.q;
      const { q, by, at, more, round, last } = message;
      const parts = { ...(at === undefined ? {} : { at }), ...(more === undefined ? {} : { more }), ...(round === undefined ? {} : { round }), ...(last === undefined ? {} : { last }) };
      const frozen: FrozenSet = { q, by, ...parts };
      return stay({ ...model, frozen, ...(locks ? { state: "locked", open: null } : {}) });
    }
    case "bye":
      return stay({ ...model, link: "gone", bye: message.why });
  }
}

/** An acknowledged frame: off the outbox, and what it did to the room, by the room's own rule ({@link afterShow}). */
function acked(model: HostModel, n: number): HostModel {
  const frame = model.outbox.find((sent) => sent.n === n);
  const next = { ...model, outbox: model.outbox.filter((sent) => sent.n > n) };
  if (frame === undefined || next.state === null) return next;
  if (frame.t === "end" && next.state !== "ended") return { ...next, state: "ended", open: null };
  if (frame.t !== "show") return next;
  const place = next.state === "locked" ? next.frozen : next.open;
  const shut = next.frozen?.last === true ? (next.frozen.round ?? null) : null;
  const move = afterShow({ state: next.state, q: place?.q ?? null, round: place?.round ?? null, shut }, frame.show);
  if (move.opens && frame.show.at === "question") {
    const { q, round } = frame.show;
    return { ...next, state: move.state, open: { q: q.id, answered: [], ...(round === undefined ? {} : { round }) } };
  }
  return { ...next, state: move.state, open: move.state === "open" ? next.open : null };
}

/**
 * The room's whole picture: it replaces what the host knew. Frames above its `hostN` were not applied; after a
 * reconnect they are sent again, numbered on from `hostN` — on a live link they are still on their way.
 */
function pictured(model: HostModel, picture: HostPicture): HostStepped {
  const pending = model.outbox.filter((sent) => sent.n > picture.hostN);
  const resend = model.link === "waiting";
  const outbox = resend ? pending.map((sent, index): HostFrame => ({ ...sent, n: picture.hostN + 1 + index })) : pending;
  const { round } = picture.open ?? {};
  const open = picture.open === undefined ? null : { q: picture.open.q, answered: [...picture.open.answered].sort((a, b) => a - b), ...(round === undefined ? {} : { round }) };
  const n = resend ? picture.hostN + outbox.length : Math.max(model.n, picture.hostN);
  const next: HostModel = { ...model, link: "on", n, outbox, state: picture.state, seats: [...picture.seats].sort(bySeat), open, frozen: picture.frozen ?? null };
  return { model: next, send: resend ? outbox : [] };
}
