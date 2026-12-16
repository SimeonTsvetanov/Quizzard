// How the team's answer stands on the phone (src/phone/states.ts; SPEC O3, O5, B4, §4b): every state read from the
// phone's model — nothing, sending, saved, not saved, refused, the clock at 0, final, late, revealed — and the property
// that „Записано“ shows only for the very answer the room applied last and only when no newer one is on its way,
// whatever the order of typing, the room's answers, lost sockets and coming back — also as the one line of a screen of
// several questions (ON-06c), which waits for every answer of the screen.
import { type Given, type PhoneDown, type PhoneModel, type PhonePicture, type PhoneQuestion, type PhoneUp, PROTOCOL, phoneModel, phoneStart } from "@simeonts/quizzard-quiz-online-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { finalOf, padViewOf, revealedOf, screenStatusOf, waitedOf } from "../src/phone/states.ts";

const Q: PhoneQuestion = { id: "q1", no: 3, of: 12, text: "Capital?", type: "open" };
const PICTURE: PhonePicture = { v: PROTOCOL, state: "open", now: 1_000, lang: "en", name: "Owls", hero: "duck", n: 0, show: { at: "question", q: Q, clock: { run: true, leftMs: 30_000 } }, ends: 31_000 };
const paris: Given = { type: "open", text: "Paris" };
const rome: Given = { type: "open", text: "Rome" };
const open = { leftMs: 10_000, isDraft: false } as const;

const down = (model: PhoneModel, message: PhoneDown): PhoneModel => phoneModel(model, { type: "down", frame: { v: PROTOCOL, message } }, 0).model;
const typed = (model: PhoneModel, given: Given | null): PhoneModel => phoneModel(model, { type: "answer", given }, 0).model;

/** A phone in the room with question q1 open. */
function seated(): PhoneModel {
  const joining = phoneModel(phoneModel(phoneStart(), { type: "connect" }, 0).model, { type: "join", name: "Owls", hero: "duck" }, 0).model;
  return down(joining, { t: "joined", seat: 1, token: "T".repeat(22), picture: PICTURE });
}

describe("padViewOf", () => {
  it("nothing given: no line, the pad open", () => {
    expect(padViewOf(seated(), open)).toEqual({ given: null, status: { kind: "none" }, isOpen: true });
  });

  it("sending until the room saves that answer, then „Записано“ for it", () => {
    const sent = typed(seated(), paris);
    expect(padViewOf(sent, open)).toEqual({ given: paris, status: { kind: "sending" }, isOpen: true });
    expect(padViewOf(down(sent, { t: "saved", q: "q1", n: 1 }), open)).toEqual({ given: paris, status: { kind: "saved", given: paris }, isOpen: true });
  });

  it("typed and not sent: not saved, with the answer that counts", () => {
    const saved = down(typed(seated(), paris), { t: "saved", q: "q1", n: 1 });
    expect(padViewOf(saved, { leftMs: 5_000, isDraft: true }).status).toEqual({ kind: "draft", saved: { given: paris } });
    expect(padViewOf(seated(), { leftMs: 5_000, isDraft: true }).status).toEqual({ kind: "draft", saved: null });
  });

  it("a refusal for shape or size: the saved answer still counts, the pad stays open", () => {
    const saved = down(typed(seated(), paris), { t: "saved", q: "q1", n: 1 });
    const refused = down(typed(saved, rome), { t: "refused", q: "q1", n: 2, why: "size" });
    expect(padViewOf(refused, open)).toEqual({ given: paris, status: { kind: "refused", why: "size", saved: { given: paris } }, isOpen: true });
  });

  it("the clock at 0 locks the pad and waits for the room; the room has not made it final", () => {
    const saved = down(typed(seated(), paris), { t: "saved", q: "q1", n: 1 });
    expect(padViewOf(saved, { leftMs: 0, isDraft: false })).toEqual({ given: paris, status: { kind: "timeUp", saved: { given: paris } }, isOpen: false });
    expect(finalOf(saved)).toBeNull();
  });

  it("no clock: the pad stays open", () => {
    expect(padViewOf(seated(), { leftMs: null, isDraft: false }).isOpen).toBe(true);
  });
});

describe("finalOf", () => {
  it("the room locked it before the time: closed by the quizmaster, the saved answer counts", () => {
    const saved = down(typed(seated(), paris), { t: "saved", q: "q1", n: 1 });
    const locked = down(saved, { t: "picture", picture: { ...PICTURE, state: "locked", now: 5_000, n: 1, own: { q: "q1", given: paris, final: true } } });
    expect(finalOf(locked)).toEqual({ answers: [{ question: Q, own: paris, late: null }], byTime: false });
  });

  it("the room's clock ran out: by time; nothing given is no answer", () => {
    const locked = down(seated(), { t: "picture", picture: { ...PICTURE, state: "locked", now: 31_000 } });
    expect(finalOf(locked)).toEqual({ answers: [{ question: Q, own: null, late: null }], byTime: true });
  });

  it("a late change: the saved answer and the change that did not arrive in time (P5b)", () => {
    const saved = down(typed(seated(), paris), { t: "saved", q: "q1", n: 1 });
    const late = down(typed(saved, rome), { t: "refused", q: "q1", n: 2, why: "late" });
    expect(finalOf(late)).toEqual({ answers: [{ question: Q, own: paris, late: { given: rome } }], byTime: false });
  });
});

describe("revealedOf", () => {
  const result = { q: "q1", right: "Paris", own: paris, mark: "right", points: 1 } as const;
  const waiting = (model: PhoneModel): PhoneModel => down(model, { t: "picture", picture: { ...PICTURE, state: "idle", show: { at: "wait" }, ends: null } });

  it("shows the result while the room waits, with the question it belongs to", () => {
    expect(revealedOf(down(waiting(seated()), { t: "result", result }))).toEqual({ items: [{ result, question: Q, own: paris }] });
  });

  it("not while the question is still open; a result of another question has no words", () => {
    expect(revealedOf(down(seated(), { t: "result", result }))).toBeNull();
    // Results stay through the round (Moni 2026-12-16): an older one never covers the final answer of the question just
    // asked; with no question asked since the round began, it is shown without words.
    expect(revealedOf(down(waiting(seated()), { t: "result", result: { ...result, q: "q0" } }))).toBeNull();
    const afresh = down(down(seated(), { t: "picture", picture: { ...PICTURE, state: "idle", show: { at: "round", round: { no: 1, of: 2, name: "r1", kind: "standard" } }, ends: null } }), { t: "result", result: { ...result, q: "q0" } });
    expect(revealedOf(waiting(afresh))?.items).toEqual([{ result: { ...result, q: "q0" }, question: null, own: paris }]);
  });

  it("a wait after the question shows its final answer until its result comes", () => {
    const saved = down(typed(seated(), paris), { t: "saved", q: "q1", n: 1 });
    expect(waitedOf(waiting(saved))).toEqual({ answers: [{ question: Q, own: paris, late: null }], byTime: false });
    expect(waitedOf(waiting(down(seated(), { t: "picture", picture: { ...PICTURE, state: "idle", show: { at: "round", round: { no: 1, of: 2, name: "r1", kind: "standard" } }, ends: null } })))).toBeNull();
  });
});

/** What the room does in the property: an answer arrives, it is refused, a socket is lost, the phone comes back. */
type Step = { readonly t: "type"; readonly given: Given | null } | { readonly t: "deliver"; readonly refuse: boolean } | { readonly t: "drop" } | { readonly t: "back" };

const givens: fc.Arbitrary<Given | null> = fc.constantFrom(null, paris, rome, { type: "open", text: "Oslo" });
const steps = fc.array(fc.oneof(givens.map((given): Step => ({ t: "type", given })), fc.boolean().map((refuse): Step => ({ t: "deliver", refuse })), fc.constant<Step>({ t: "drop" }), fc.constant<Step>({ t: "back" })), { maxLength: 40 });

/** A room that applies answers in order above its running number, as online-core's `roomStep` does. */
interface FakeRoom {
  n: number;
  applied: { readonly given: Given | null } | null;
  wire: { readonly n: number; readonly given: Given | null }[];
}

/** The phone's frames go on the wire. */
function onWire(room: FakeRoom, send: readonly PhoneUp[]): void {
  for (const frame of send) if (frame.t === "answer") room.wire.push({ n: frame.n, given: frame.given });
}

/** One step of the property: the phone's model and the room after it. */
function play(model: PhoneModel, room: FakeRoom, step: Step): PhoneModel {
  switch (step.t) {
    case "type": {
      const out = phoneModel(model, { type: "answer", given: step.given }, 0);
      onWire(room, out.send);
      return out.model;
    }
    case "deliver": {
      const frame = room.wire.shift();
      if (frame === undefined || frame.n <= room.n) return model;
      if (step.refuse) return down(model, { t: "refused", q: "q1", n: frame.n, why: "shape" });
      room.n = frame.n;
      room.applied = { given: frame.given };
      return down(model, { t: "saved", q: "q1", n: frame.n });
    }
    case "drop":
      room.wire = [];
      return phoneModel(model, { type: "drop" }, 0).model;
    case "back": {
      if (model.link !== "off") return model;
      const connected = phoneModel(model, { type: "connect" }, 0).model;
      const own = room.applied === null ? {} : { own: { q: "q1", given: room.applied.given, final: false } };
      const out = phoneModel(connected, { type: "down", frame: { v: PROTOCOL, message: { t: "picture", picture: { ...PICTURE, n: room.n, ...own } } } }, 0);
      onWire(room, out.send);
      return out.model;
    }
  }
}

describe("„Записано“ (B4)", () => {
  it("shows only the answer the room applied last, and only when no newer answer is on its way", () => {
    fc.assert(fc.property(steps, (list) => {
      const room: FakeRoom = { n: 0, applied: null, wire: [] };
      let model = seated();
      let newest: Given | null | undefined;
      let isNewestRefused = false;
      for (const step of list) {
        const before = model;
        model = play(model, room, step);
        if (step.t === "type" && model.n > before.n) [newest, isNewestRefused] = [step.given, false];
        if (model.answers[0]?.refused === "shape" && before.answers[0]?.refused !== "shape" && room.n < model.n && model.sending.length === 0) isNewestRefused = true;
        const { status, given } = padViewOf(model, open);
        if (status.kind !== "saved") continue;
        expect(status.given).toEqual(room.applied?.given);
        expect(given).toEqual(status.given);
        // Nothing newer on its way, and the newest answer typed is the one saved — unless the room refused that one.
        expect(model.sending).toEqual([]);
        if (newest !== undefined && !isNewestRefused) expect(status.given).toEqual(newest);
      }
    }));
  });
});

describe("„Записано“ on a screen of several questions (B4, PLAN ON-06c)", () => {
  const asked = (no: number): PhoneQuestion => ({ id: `p${String(no)}`, no, of: 4, text: `Name ${String(no)}`, type: "list", asks: no });
  const SCREEN: PhonePicture = { ...PICTURE, show: { at: "question", q: asked(1), more: [asked(2), asked(3), asked(4)], clock: null }, ends: null };
  const QS = ["p1", "p2", "p3", "p4"] as const;
  const list = (...items: string[]): Given => ({ type: "list", items });
  type ScreenStep = { readonly t: "type"; readonly q: string; readonly given: Given | null } | { readonly t: "deliver"; readonly refuse: boolean } | { readonly t: "drop" } | { readonly t: "back" };
  const screenSteps = fc.array(fc.oneof(
    fc.record({ q: fc.constantFrom(...QS), given: fc.constantFrom(null, list("a"), list("b", "c")) }).map(({ q, given }): ScreenStep => ({ t: "type", q, given })),
    fc.boolean().map((refuse): ScreenStep => ({ t: "deliver", refuse })),
    fc.constant<ScreenStep>({ t: "drop" }),
    fc.constant<ScreenStep>({ t: "back" }),
  ), { maxLength: 50 });
  const room = { n: 0, applied: new Map<string, Given | null>(), wire: [] as { readonly q: string; readonly n: number; readonly given: Given | null }[] };
  const wire = (send: readonly PhoneUp[]): void => { for (const frame of send) if (frame.t === "answer") room.wire.push({ q: frame.q, n: frame.n, given: frame.given }); };

  /** One step of the room and the team: an answer to any question, the room's reply, a lost socket, coming back. */
  function playScreen(model: PhoneModel, step: ScreenStep): PhoneModel {
    switch (step.t) {
      case "type": {
        const out = phoneModel(model, { type: "answer", q: step.q, given: step.given }, 0);
        wire(out.send);
        return out.model;
      }
      case "deliver": {
        const frame = room.wire.shift();
        if (frame === undefined || frame.n <= room.n) return model;
        if (step.refuse) return down(model, { t: "refused", q: frame.q, n: frame.n, why: "shape" });
        room.n = frame.n;
        room.applied.set(frame.q, frame.given);
        return down(model, { t: "saved", q: frame.q, n: frame.n });
      }
      case "drop":
        room.wire = [];
        return phoneModel(model, { type: "drop" }, 0).model;
      case "back": {
        if (model.link !== "off") return model;
        const owns = [...room.applied].map(([q, given]) => ({ q, given, final: false }));
        const own = owns.find((each) => each.q === "p1");
        const ownMore = owns.filter((each) => each.q !== "p1");
        const out = phoneModel(phoneModel(model, { type: "connect" }, 0).model, { type: "down", frame: { v: PROTOCOL, message: { t: "picture", picture: { ...SCREEN, n: room.n, ...(own === undefined ? {} : { own }), ...(ownMore.length === 0 ? {} : { ownMore }) } } } }, 0);
        wire(out.send);
        return out.model;
      }
    }
  }

  it("the screen's one line says „Записано“ only when nothing of the screen is on its way and each saved answer is the room's", () => {
    fc.assert(fc.property(screenSteps, (played) => {
      Object.assign(room, { n: 0, applied: new Map(), wire: [] });
      let model = down(phoneModel(phoneModel(phoneStart(), { type: "connect" }, 0).model, { type: "join", name: "Owls", hero: "duck" }, 0).model, { t: "joined", seat: 1, token: "T".repeat(22), picture: SCREEN });
      for (const step of played) {
        model = playScreen(model, step);
        const views = QS.map((q) => padViewOf(model, { leftMs: null, isDraft: false, q }));
        if (screenStatusOf(views).kind !== "saved") continue;
        expect(model.sending).toEqual([]);
        expect(views.some((view) => view.status.kind === "sending")).toBe(false);
        views.forEach((view, index) => { if (view.status.kind === "saved") expect(view.status.given).toEqual(room.applied.get(QS[index] ?? "")); });
      }
    }));
  });
});
