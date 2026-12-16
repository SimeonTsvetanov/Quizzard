// The phone's model on a screen of several questions (PLAN ON-06c; ARCHITECTURE §4): one answer state per question on
// show — sending, saved, refused, final — numbered on one running count; one lock or one late refusal makes them all
// final; `ownMore` gives them back after `back` or a reload, and after `back` each open question's newest unconfirmed
// answer is sent again; results come per question. And the property that a question shows „saved“ only for exactly the
// answer the room applied to it last, with nothing newer to it on its way, whatever the order of typing and the room.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type PhoneDown, type PhoneModel, type PhonePicture, type PhoneQuestion, type PhoneUp, PROTOCOL, type Result, phoneAnswerOf, phoneAnswerView, phoneModel, phoneStart } from "../src/index.ts";

const asked = (no: number): PhoneQuestion => ({ id: `p${String(no)}`, no, of: 4, text: `Name ${String(no)}`, type: "list", asks: no });
const [P1, P2, P3, P4] = [asked(1), asked(2), asked(3), asked(4)];
const PICTURE: PhonePicture = { v: PROTOCOL, state: "open", now: 1_000, lang: "en", name: "Lions", hero: "duck", n: 0, show: { at: "question", q: P1, more: [P2, P3, P4], clock: null }, ends: null };
const TOKEN = "T".repeat(22);
const list = (...items: string[]): Given => ({ type: "list", items });

const down = (model: PhoneModel, message: PhoneDown): ReturnType<typeof phoneModel> => phoneModel(model, { type: "down", frame: { v: PROTOCOL, message } }, 0);
const typed = (model: PhoneModel, q: string, given: Given | null): ReturnType<typeof phoneModel> => phoneModel(model, { type: "answer", q, given }, 0);
const states = (model: PhoneModel): readonly (string | null)[] => ["p1", "p2", "p3", "p4"].map((q) => phoneAnswerView(model, q)?.state ?? null);

/** A phone seated on seat 1 with the pyramid's four questions open. */
function seated(picture: PhonePicture = PICTURE): PhoneModel {
  const joining = phoneModel(phoneModel(phoneStart(), { type: "connect" }, 0).model, { type: "join", name: "Lions", hero: "duck" }, 0).model;
  return down(joining, { t: "joined", seat: 1, token: TOKEN, picture }).model;
}

describe("a screen of several questions", () => {
  it("keeps an answer state per question, in the show's order, on one running count", () => {
    const model = seated();
    expect(model.answers.map((answer) => answer.q)).toEqual(["p1", "p2", "p3", "p4"]);
    const first = typed(model, "p3", list("Helium"));
    expect(first.send).toEqual([{ t: "answer", q: "p3", n: 1, given: list("Helium") }]);
    const second = typed(first.model, "p1", list("Musala"));
    expect(second.send).toEqual([{ t: "answer", q: "p1", n: 2, given: list("Musala") }]);
    expect(states(second.model)).toEqual(["sending", null, "sending", null]);
    const saved = down(second.model, { t: "saved", q: "p3", n: 1 }).model;
    expect(states(saved)).toEqual(["sending", null, "saved", null]);
    expect(states(down(saved, { t: "saved", q: "p1", n: 2 }).model)).toEqual(["saved", null, "saved", null]);
    expect(typed(model, "p9", list("x")).send).toEqual([]);
  });

  it("a refusal for shape stays with its question; a late one makes every question final, the change kept beside its own", () => {
    const saved = down(typed(seated(), "p2", list("Danube")).model, { t: "saved", q: "p2", n: 1 }).model;
    const sent = typed(typed(saved, "p2", list("Rhine")).model, "p4", list("Elbe")).model;
    const shape = down(sent, { t: "refused", q: "p4", n: 3, why: "shape" }).model;
    expect([phoneAnswerOf(shape, "p4")?.refused, phoneAnswerOf(shape, "p2")?.refused]).toEqual(["shape", null]);
    const late = down(sent, { t: "refused", q: "p2", n: 2, why: "late" }).model;
    expect(states(late)).toEqual(["final", "final", "final", "final"]);
    expect([phoneAnswerOf(late, "p2")?.late, phoneAnswerOf(late, "p4")?.late, phoneAnswerView(late, "p2")?.given]).toEqual([{ given: list("Rhine") }, null, list("Danube")]);
    expect(typed(late, "p3", list("x")).send).toEqual([]);
  });

  it("the lock freezes all: each question's own answer from `own` and `ownMore`, final", () => {
    const sent = typed(seated(), "p1", list("Musala")).model;
    const own = (q: string, given: Given | null) => ({ q, given, final: true });
    const locked = down(sent, { t: "picture", picture: { ...PICTURE, state: "locked", n: 1, own: own("p1", list("Musala")), ownMore: [own("p2", null), own("p3", null), own("p4", list("Elbe"))] } }).model;
    expect(states(locked)).toEqual(["final", "final", "final", "final"]);
    expect(locked.answers.map((answer) => answer.saved?.given ?? null)).toEqual([list("Musala"), null, null, list("Elbe")]);
  });

  it("a reload gets every question's answer back from `ownMore`", () => {
    const ownMore = [{ q: "p3", given: list("Helium", "Neon"), final: false }];
    const back = phoneModel(phoneStart({ seat: 1, token: TOKEN }), { type: "connect" }, 0).model;
    const model = down(back, { t: "picture", picture: { ...PICTURE, n: 4, ownMore } }).model;
    expect(states(model)).toEqual([null, null, "saved", null]);
    expect([phoneAnswerView(model, "p3")?.given, model.n]).toEqual([list("Helium", "Neon"), 4]);
  });

  it("after `back`, sends again each open question's newest answer the picture does not hold, in running order", () => {
    let model = typed(typed(seated(), "p2", list("Danube")).model, "p4", list("Elbe")).model;
    model = phoneModel(model, { type: "drop" }, 0).model;
    for (const [q, given] of [["p2", list("Rhine")], ["p4", list("Oder")], ["p1", list("Musala")], ["p2", list("Sava")]] as const) model = typed(model, q, given).model;
    const back = phoneModel(model, { type: "connect" }, 0);
    expect(back.send).toEqual([{ t: "back", seat: 1, token: TOKEN, n: 6 }]);
    // The room applied n 1 and n 2 before the socket went (the picture's n is 2): p2's Danube, then p4's Elbe.
    const ownMore = [{ q: "p2", given: list("Danube"), final: false }, { q: "p4", given: list("Elbe"), final: false }];
    const again = down(back.model, { t: "picture", picture: { ...PICTURE, n: 2, ownMore } });
    expect(again.send).toEqual([{ t: "answer", q: "p4", n: 4, given: list("Oder") }, { t: "answer", q: "p1", n: 5, given: list("Musala") }, { t: "answer", q: "p2", n: 6, given: list("Sava") }]);
    expect(states(again.model)).toEqual(["sending", "sending", null, "sending"]);
    const locked = down(back.model, { t: "picture", picture: { ...PICTURE, state: "locked", n: 2, ownMore } });
    expect([locked.send, states(locked.model)]).toEqual([[], ["final", "final", "final", "final"]]);
  });

  it("keeps the questions and the answers while the room waits; results come one per question and stay for the round (Moni 2026-12-16)", () => {
    const own = (q: string, given: Given | null) => ({ q, given, final: true });
    const locked = down(seated(), { t: "picture", picture: { ...PICTURE, state: "locked", own: own("p1", list("Musala")), ownMore: [own("p2", list("Danube"))] } }).model;
    const waiting = down(locked, { t: "picture", picture: { ...PICTURE, state: "idle", show: { at: "wait" } } }).model;
    expect(waiting.answers).toEqual([]);
    expect(waiting.asked.map((each) => [each.question.id, each.own])).toEqual([["p1", list("Musala")], ["p2", list("Danube")], ["p3", null], ["p4", null]]);
    const result = (q: string, mark: Result["mark"]): Result => ({ q, right: "Musala", own: null, mark, points: mark === "wait" ? null : 1 });
    const one = down(down(waiting, { t: "result", result: result("p2", "wait") }).model, { t: "result", result: result("p1", "right") }).model;
    const two = down(one, { t: "result", result: result("p2", "wrong") }).model;
    expect(two.results).toEqual([result("p1", "right"), result("p2", "wrong")]);
    const next = down(two, { t: "picture", picture: { ...PICTURE, show: { at: "question", q: { ...P1, id: "q9" }, clock: null } } }).model;
    expect([next.asked.map((each) => each.question.id), next.results]).toEqual([["q9"], [result("p1", "right"), result("p2", "wrong")]]);
  });
});

/** What happens in the property: a question's answer is typed, the room answers the oldest frame, the socket drops or comes back. */
type Step = { readonly t: "type"; readonly q: string; readonly given: Given | null } | { readonly t: "deliver"; readonly refuse: boolean } | { readonly t: "drop" } | { readonly t: "back" };

const QS = ["p1", "p2", "p3", "p4"] as const;
const steps = fc.array(fc.oneof(
  fc.record({ q: fc.constantFrom(...QS), given: fc.constantFrom(null, list("a"), list("b"), list("c", "d")) }).map(({ q, given }): Step => ({ t: "type", q, given })),
  fc.boolean().map((refuse): Step => ({ t: "deliver", refuse })),
  fc.constant<Step>({ t: "drop" }),
  fc.constant<Step>({ t: "back" }),
), { maxLength: 50 });

/** A room that applies answers in order above its running number, one per question, as online-core's `roomStep` does. */
interface FakeRoom {
  n: number;
  readonly applied: Map<string, Given | null>;
  wire: { readonly q: string; readonly n: number; readonly given: Given | null }[];
}

function onWire(room: FakeRoom, send: readonly PhoneUp[]): void {
  for (const frame of send) if (frame.t === "answer") room.wire.push({ q: frame.q, n: frame.n, given: frame.given });
}

function play(model: PhoneModel, room: FakeRoom, step: Step): PhoneModel {
  switch (step.t) {
    case "type": {
      const out = typed(model, step.q, step.given);
      onWire(room, out.send);
      return out.model;
    }
    case "deliver": {
      const frame = room.wire.shift();
      if (frame === undefined || frame.n <= room.n) return model;
      if (step.refuse) return down(model, { t: "refused", q: frame.q, n: frame.n, why: "shape" }).model;
      room.n = frame.n;
      room.applied.set(frame.q, frame.given);
      return down(model, { t: "saved", q: frame.q, n: frame.n }).model;
    }
    case "drop":
      room.wire = [];
      return phoneModel(model, { type: "drop" }, 0).model;
    case "back": {
      if (model.link !== "off") return model;
      const owns = [...room.applied].map(([q, given]) => ({ q, given, final: false }));
      const own = owns.find((each) => each.q === "p1");
      const ownMore = owns.filter((each) => each.q !== "p1");
      const picture: PhonePicture = { ...PICTURE, n: room.n, ...(own === undefined ? {} : { own }), ...(ownMore.length === 0 ? {} : { ownMore }) };
      const out = down(phoneModel(model, { type: "connect" }, 0).model, { t: "picture", picture });
      onWire(room, out.send);
      return out.model;
    }
  }
}

describe("„saved“ on a screen of several questions (B4)", () => {
  it("each question shows saved only for the answer the room applied to it last, with nothing newer to it on its way", () => {
    fc.assert(fc.property(steps, (list) => {
      const room: FakeRoom = { n: 0, applied: new Map(), wire: [] };
      let model = seated();
      for (const step of list) {
        model = play(model, room, step);
        for (const q of QS) {
          const view = phoneAnswerView(model, q);
          if (view?.state !== "saved") continue;
          expect(view.given).toEqual(room.applied.get(q));
          expect(model.sending.filter((sent) => sent.q === q)).toEqual([]);
        }
      }
    }));
  });
});
