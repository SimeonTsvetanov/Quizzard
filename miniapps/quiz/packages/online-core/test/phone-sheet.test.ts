// The phone's model of a round whose answers stay open (docs/online/EARLIER-ANSWERS.md §2.5, A2): any question shown so
// far takes an answer, typed offline too; what comes too late is told; and "the quizmaster has your answers" is read only
// from the quizmaster's receipt, compared by running number with what the room confirmed.
import { describe, expect, it } from "vitest";
import {
  type OwnAnswer, PROTOCOL, type PhoneDown, type PhoneInput, type PhoneModel, type PhonePicture, type PhoneUp, type SheetPicture, type Show,
  phoneAnswerView, phoneHandedIn, phoneLateBefore, phoneLeftMs, phoneModel, phoneRound, phoneStart, phoneTakes,
} from "../src/index.ts";
import { omit, question, shown, text } from "./round-room.ts";

const TOKEN = "T000000000000000000001";

/** A phone in a room: its model after each input, and what it sent. */
class Phone {
  model: PhoneModel = phoneStart({ seat: 1, token: TOKEN });
  readonly sent: PhoneUp[] = [];

  input(input: PhoneInput): void {
    const stepped = phoneModel(this.model, input, 0);
    this.model = stepped.model;
    this.sent.push(...stepped.send);
  }

  down(message: PhoneDown): void { this.input({ type: "down", frame: { v: PROTOCOL, message } }); }
  type(q: string, value: string | null): void { this.input({ type: "answer", q, given: value === null ? null : text(value) }); }
  saved(q: string, n: number): void { this.down({ t: "saved", q, n }); }
  receipt(have: readonly { readonly q: string; readonly n: number }[], round = "s1"): void { this.down({ t: "receipt", receipt: { round, have } }); }

  picture(show: Show, change: Partial<PhonePicture> = {}): void {
    const sheet: SheetPicture | undefined = show.at === "question" && show.round !== undefined ? { round: show.round, own: [] } : undefined;
    this.down({ t: "picture", picture: { v: PROTOCOL, state: show.at === "question" ? "open" : "idle", now: 0, lang: "en", name: "Owls", hero: "owl", n: this.model.n, show, ends: null, ...(sheet === undefined ? {} : { sheet }), ...change } });
  }
}

/** A phone on question `no` of the round. */
function on(no: number, change: Partial<PhonePicture> = {}): Phone {
  const phone = new Phone();
  phone.input({ type: "connect" });
  phone.picture(shown(no), change);
  return phone;
}

const own = (q: string, value: string, n: number, final = false): OwnAnswer => ({ q, given: text(value), final, n });
const shut = (owns: readonly OwnAnswer[]): Partial<PhonePicture> => ({ sheet: { round: "s1", shut: true, own: owns } });

describe("answering any question of the round", () => {
  it("an earlier question takes an answer and says how it stands; the screen's question is untouched", () => {
    const phone = on(3);
    phone.type("q1", "Vienna");
    expect(phone.sent.at(-1)).toEqual({ t: "answer", q: "q1", n: 1, given: text("Vienna") });
    expect(phoneAnswerView(phone.model, "q1")).toEqual({ given: text("Vienna"), state: "sending" });
    phone.saved("q1", 1);
    expect(phoneAnswerView(phone.model, "q1")).toEqual({ given: text("Vienna"), state: "saved" });
    expect(phoneAnswerView(phone.model)).toBeNull();
    expect(phoneRound(phone.model).map(({ question: { id }, isOnScreen, isOpen, view }) => [id, isOnScreen, isOpen, view?.state ?? null])).toEqual([["q1", false, true, "saved"], ["q2", false, true, null], ["q3", true, true, null]]);
  });

  it("an answer typed as the host moves on goes out as an earlier answer: before the next picture, and after it", () => {
    const phone = on(1);
    phone.picture(shown(1), { state: "locked" });
    phone.type("q1", "between");
    phone.picture(shown(2));
    phone.type("q1", "after");
    expect(phone.sent.slice(-2)).toEqual([{ t: "answer", q: "q1", n: 1, given: text("between") }, { t: "answer", q: "q1", n: 2, given: text("after") }]);
    expect(phoneAnswerView(phone.model, "q1")).toEqual({ given: text("after"), state: "sending" });
  });

  it("a clock that is only shown never stops an answer; a hard one stops the question on the screen, as today", () => {
    const phone = on(2, { ends: 5_000 });
    const left = phoneLeftMs(phone.model, 6_000);
    expect(left).toBe(0);
    expect([phoneTakes(phone.model, left), phoneTakes(phone.model, left, "q1"), phoneTakes(phone.model, left, "q9")]).toEqual([true, true, false]);
    phone.picture(omit(shown(1), "soft"));
    expect([phoneTakes(phone.model, 0), phoneTakes(phone.model, 1)]).toEqual([false, true]);
  });

  it("a screen without a declared round is as it was: nothing earlier, no sheet, closed between its questions", () => {
    const phone = on(1);
    phone.picture(omit(shown(1), "round", "soft"), { state: "locked" });
    const count = phone.sent.length;
    phone.type("q1", "late");
    expect(phone.sent).toHaveLength(count);
    expect(phone.model).toMatchObject({ earlier: [], sheet: null });
    expect([phoneRound(phone.model), phoneHandedIn(phone.model), phoneTakes(phone.model, null)]).toEqual([[], null, false]);
  });

  it("offline, changes to several questions wait; after coming back the newest of each goes out again, by number", () => {
    const phone = on(3);
    phone.input({ type: "drop" });
    phone.type("q1", "a");
    phone.type("q3", "b");
    phone.type("q1", "c");
    phone.input({ type: "connect" });
    const count = phone.sent.length;
    phone.picture(shown(4), { n: 0 });
    expect(phone.sent.slice(count)).toEqual([{ t: "answer", q: "q3", n: 2, given: text("b") }, { t: "answer", q: "q1", n: 3, given: text("c") }]);
  });

  it("a phone that reloads mid-round has every answer back from the room's picture and numbers on", () => {
    const phone = new Phone();
    phone.input({ type: "connect" });
    expect(phone.sent.at(-1)).toEqual({ t: "back", seat: 1, token: TOKEN, n: 0 });
    phone.picture(shown(3), { n: 7, own: own("q3", "three", 7), sheet: { round: "s1", own: [own("q1", "one", 4)] } });
    expect(phoneRound(phone.model).map((item) => item.view?.given ?? null)).toEqual([text("one"), null, text("three")]);
    phone.type("q1", "new");
    expect(phone.sent.at(-1)).toMatchObject({ q: "q1", n: 8 });
  });
});

describe("the sheet is shut", () => {
  it("every question of the round reads its confirmed answer, final, also while the round's answers are shown", () => {
    const phone = on(2);
    phone.type("q1", "Vienna");
    phone.saved("q1", 1);
    phone.picture({ at: "wait" }, shut([own("q1", "Vienna", 1, true)]));
    expect(phoneRound(phone.model).map(({ isOpen, view }) => [isOpen, view])).toEqual([[false, { given: text("Vienna"), state: "final" }], [false, null]]);
    phone.picture({ at: "round", round: { no: 2, of: 2, name: "Next", kind: "standard" } });
    expect([phoneRound(phone.model), phoneHandedIn(phone.model)]).toEqual([[], null]);
  });

  it("a change refused as late is told with its question, and the confirmed answer counts; other questions stay open", () => {
    const phone = on(2);
    phone.type("q1", "first");
    phone.saved("q1", 1);
    phone.type("q1", "second");
    phone.down({ t: "refused", q: "q1", n: 2, why: "late" });
    expect(phone.model.answers.some((answer) => answer.final)).toBe(false);
    phone.picture({ at: "wait" }, shut([own("q1", "first", 1, true)]));
    phone.receipt([{ q: "q1", n: 1 }]);
    expect(phoneHandedIn(phone.model)).toEqual({ state: "held", sent: 1, have: 1, missing: [], late: ["q1"] });
    expect(phoneRound(phone.model)[0]?.view).toEqual({ given: text("first"), state: "final" });
  });

  it("changes typed offline while the round was shut are late, one per question — never sent, never silently gone", () => {
    const phone = on(2);
    phone.input({ type: "drop" });
    phone.type("q1", "a");
    phone.type("q1", "b");
    phone.input({ type: "connect" });
    const count = phone.sent.length;
    phone.picture({ at: "wait" }, { ...shut([]), n: 0 });
    expect(phone.sent).toHaveLength(count);
    expect(phone.model.sheet?.late).toEqual([{ q: "q1", given: text("b") }]);
  });

  it("what a pad still held as the sheet shut is late too, unless it is what counts anyway", () => {
    const phone = on(1);
    phone.type("q1", "Vienna");
    phone.saved("q1", 1);
    phone.picture({ at: "wait" }, shut([own("q1", "Vienna", 1, true)]));
    phone.type("q1", "Vienna");
    expect(phone.model.sheet?.late).toEqual([]);
    phone.type("q1", "Vienna!");
    expect(phone.model.sheet?.late).toEqual([{ q: "q1", given: text("Vienna!") }]);
  });
});

describe("'the quizmaster has your answers' comes from the receipt alone", () => {
  /** A team with q1 confirmed twice and q2 once, its round shut. */
  function handedIn(): Phone {
    const phone = on(2);
    phone.type("q1", "old");
    phone.saved("q1", 1);
    phone.type("q1", "new");
    phone.saved("q1", 2);
    phone.type("q2", "two");
    phone.saved("q2", 3);
    expect(phoneHandedIn(phone.model)).toBeNull();
    phone.picture({ at: "wait" }, shut([own("q1", "new", 2, true), own("q2", "two", 3, true)]));
    return phone;
  }

  it("waits until it comes, then holds when every answer is there in the version confirmed", () => {
    const phone = handedIn();
    expect(phoneHandedIn(phone.model)).toEqual({ state: "waiting", sent: 2, have: 0, missing: [], late: [] });
    phone.receipt([{ q: "q1", n: 2 }, { q: "q2", n: 3 }]);
    expect(phoneHandedIn(phone.model)).toEqual({ state: "held", sent: 2, have: 2, missing: [], late: [] });
  });

  it("an answer the device does not have is missing", () => {
    const phone = handedIn();
    phone.receipt([{ q: "q1", n: 2 }]);
    expect(phoneHandedIn(phone.model)).toMatchObject({ state: "missing", have: 1, missing: ["q2"] });
  });

  it("an older version of an answer is missing too: the question alone would have looked right", () => {
    const phone = handedIn();
    phone.receipt([{ q: "q1", n: 1 }, { q: "q2", n: 3 }]);
    expect(phoneHandedIn(phone.model)).toMatchObject({ state: "missing", missing: ["q1"] });
  });

  it("a room that lost an answer cannot hide it: a picture with an older version, or none, takes nothing back", () => {
    const phone = handedIn();
    phone.picture({ at: "wait" }, shut([own("q1", "old", 1, true)]));
    phone.receipt([{ q: "q1", n: 1 }]);
    expect(phoneHandedIn(phone.model)).toMatchObject({ state: "missing", missing: ["q1", "q2"] });
  });

  it("a higher number is an answer of the team the phone has not heard was saved; a cleared one needs no place there", () => {
    const phone = on(2);
    phone.type("q1", "a");
    phone.saved("q1", 1);
    phone.type("q2", "b");
    phone.type("q2", null);
    phone.saved("q2", 3);
    phone.picture({ at: "wait" }, shut([]));
    phone.receipt([{ q: "q1", n: 9 }]);
    expect(phoneHandedIn(phone.model)).toMatchObject({ state: "held", sent: 1, have: 1 });
  });

  it("another round's receipt says nothing, and a new round starts without one", () => {
    const phone = handedIn();
    phone.receipt([{ q: "q1", n: 2 }, { q: "q2", n: 3 }], "s0");
    expect(phoneHandedIn(phone.model)?.state).toBe("waiting");
    phone.receipt([{ q: "q1", n: 2 }, { q: "q2", n: 3 }]);
    phone.picture(shown(1, { round: "s2" }));
    expect(phone.model.sheet).toEqual({ round: "s2", shut: false, questions: [question(1)], confirmed: [], late: [], receipt: null });
    expect(phoneRound(phone.model).map((item) => item.question.id)).toEqual([question(1).id]);
  });

  it("a phone that reloads after the round has nothing to compare but the room's picture, and waits for the next receipt", () => {
    const phone = new Phone();
    phone.input({ type: "connect" });
    phone.picture({ at: "wait" }, { n: 3, ...shut([own("q1", "new", 2, true)]) });
    expect(phoneHandedIn(phone.model)?.state).toBe("waiting");
    phone.receipt([{ q: "q1", n: 2 }]);
    expect(phoneHandedIn(phone.model)?.state).toBe("held");
  });
});

describe("a change the room had no place for (refused by size)", () => {
  /** Question 2 of the round, with the change of question 1 refused: its older answer counts for now. */
  function refused(): Phone {
    const phone = on(2);
    phone.type("q1", "short");
    phone.saved("q1", 1);
    phone.type("q1", "long");
    phone.down({ t: "refused", q: "q1", n: 2, why: "size" });
    return phone;
  }

  it("goes out again, as a new answer, once a lock has gathered the sheet — once", () => {
    const phone = refused();
    const count = phone.sent.length;
    phone.picture(shown(2), { state: "locked" });
    expect(phone.sent.slice(count)).toEqual([{ t: "answer", q: "q1", n: 3, given: text("long") }]);
    phone.picture(shown(3));
    expect(phone.sent).toHaveLength(count + 1);
    phone.saved("q1", 3);
    phone.picture({ at: "wait" }, shut([own("q1", "long", 3, true)]));
    phone.receipt([{ q: "q1", n: 3 }]);
    expect(phoneHandedIn(phone.model)).toMatchObject({ state: "held", late: [] });
  });

  it("also when the phone was away for the lock and comes back on the next question", () => {
    const phone = refused();
    phone.input({ type: "drop" });
    phone.input({ type: "connect" });
    const count = phone.sent.length;
    phone.picture(shown(3), { n: 1 });
    expect(phone.sent.slice(count)).toEqual([{ t: "answer", q: "q1", n: 3, given: text("long") }]);
  });

  it("came too late when the round ends first: 'held' names it, and the older answer is the one that counts", () => {
    const phone = refused();
    phone.picture({ at: "wait" }, shut([own("q1", "short", 1, true)]));
    phone.receipt([{ q: "q1", n: 1 }]);
    expect(phoneHandedIn(phone.model)).toEqual({ state: "held", sent: 1, have: 1, missing: [], late: ["q1"] });
  });

  it("is dropped for what the team types next, and when a newer change was on its way as it was refused", () => {
    const phone = refused();
    phone.type("q1", "newer");
    phone.saved("q1", 3);
    phone.type("q2", "a");
    phone.type("q2", "b");
    phone.down({ t: "refused", q: "q2", n: 4, why: "size" });
    const count = phone.sent.length;
    phone.picture(shown(2), { state: "locked" });
    expect(phone.sent).toHaveLength(count);
    phone.picture({ at: "wait" }, shut([own("q1", "newer", 3, true), own("q2", "b", 5, true)]));
    expect(phoneHandedIn(phone.model)?.late).toEqual([]);
  });

  it("the refusal lost with the socket: the room's picture says that it holds the older answer", () => {
    const phone = on(2);
    phone.type("q1", "short");
    phone.saved("q1", 1);
    phone.type("q1", "long");
    phone.type("q2", "two");
    phone.input({ type: "drop" });
    phone.input({ type: "connect" });
    phone.picture({ at: "wait" }, { n: 3, ...shut([own("q1", "short", 1, true), own("q2", "two", 3, true)]) });
    phone.receipt([{ q: "q1", n: 1 }, { q: "q2", n: 3 }]);
    expect(phoneHandedIn(phone.model)).toMatchObject({ state: "held", late: ["q1"] });
  });
});

describe("changes of a round before the one on show", () => {
  /** Two changes typed offline in round s1; the phone is back when round s2 is on. */
  function backInNextRound(): Phone {
    const phone = on(2);
    phone.type("q1", "one");
    phone.saved("q1", 1);
    phone.input({ type: "drop" });
    phone.type("q1", "one!");
    phone.type("q2", "two");
    phone.input({ type: "connect" });
    phone.picture(shown(1, { round: "s2", q: question(9) }), { n: 1 });
    return phone;
  }

  it("are told with their question and what counts, and never sent into the new round", () => {
    const phone = backInNextRound();
    expect(phone.sent.filter((frame) => frame.t === "answer")).toHaveLength(1);
    expect(phoneLateBefore(phone.model)).toEqual([
      { question: question(1), given: text("one!"), counts: text("one") },
      { question: question(2), given: text("two"), counts: null },
    ]);
  });

  it("stay through the next rounds, the oldest first, until the page has shown them", () => {
    const phone = backInNextRound();
    phone.type("q9", "late");
    phone.down({ t: "refused", q: "q9", n: 4, why: "late" });
    phone.picture(shown(1, { round: "s3", q: question(20) }));
    expect(phoneLateBefore(phone.model).map((late) => late.question.id)).toEqual(["q1", "q2", "q9"]);
    phone.input({ type: "lateShown" });
    expect(phoneLateBefore(phone.model)).toEqual([]);
    expect(phone.model.past).toHaveLength(1);
  });

  it("what was shown as late at the round's end is not told again in the next; what came after it is", () => {
    const phone = on(2);
    phone.picture({ at: "wait" }, shut([]));
    phone.type("q1", "a");
    expect(phoneHandedIn(phone.model)?.late).toEqual(["q1"]);
    phone.input({ type: "lateShown" });
    expect(phoneHandedIn(phone.model)?.late).toEqual(["q1"]);
    phone.type("q2", "b");
    phone.picture(shown(1, { round: "s2", q: question(9) }));
    expect(phoneLateBefore(phone.model).map((late) => late.question.id)).toEqual(["q2"]);
  });
});
