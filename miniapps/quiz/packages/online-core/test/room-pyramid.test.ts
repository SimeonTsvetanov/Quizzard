// A screen that asks several questions at once (the Golden pyramid's; ARCHITECTURE §4, PLAN ON-07b): the host's `show`
// carries the first question as `q` and the others in `more`; a phone answers any of them by id, the seat keeps one
// answer per question, "answered" reaches the host at its first; the lock freezes them all, the phones' pictures give
// each its own answers, and a socket that closes before the lock writes them all to its seat.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { type HostIntent, type PhoneQuestion, type Show, rowsWritten } from "../src/index.ts";
import { type Shell, connectHost, joinTeam, makeShell } from "./room-shell.ts";

const asked = (no: number): PhoneQuestion => ({ id: `p${String(no)}`, no, of: 4, text: `Name ${String(no)}`, type: "list", asks: no });
const PYRAMID: Show = { at: "question", q: asked(1), more: [asked(2), asked(3), asked(4)], clock: null };
const list = (...items: string[]): Given => ({ type: "list", items });

/** A room with a host, two teams and the pyramid's four questions on show. */
function pyramid(): { shell: Shell; send: (intent: HostIntent) => void } {
  const shell = makeShell();
  connectHost(shell);
  joinTeam(shell, "p1", "Lions", "banana-nerd");
  joinTeam(shell, "p2", "Tigers", "cactus-cool");
  let n = 0;
  const send = (intent: HostIntent): void => {
    n += 1;
    shell.frame("host", { ...intent, n });
  };
  send({ t: "show", show: PYRAMID });
  return { shell, send };
}

describe("a screen of several questions", () => {
  it("takes an answer to any of them, checked against its own question; the host hears 'answered' once, for the show's q", () => {
    const { shell } = pyramid();
    shell.frame("p1", { t: "answer", q: "p3", n: 1, given: list("Danube", "Rhine", "Elbe") });
    shell.frame("p1", { t: "answer", q: "p2", n: 2, given: list("Danube", "Rhine", "Elbe") });
    shell.frame("p1", { t: "answer", q: "p2", n: 3, given: list("Oder") });
    shell.frame("p1", { t: "answer", q: "p9", n: 4, given: list("Nile") });
    expect(shell.sent("p1").slice(-4)).toEqual([
      { t: "saved", q: "p3", n: 1 },
      { t: "refused", q: "p2", n: 2, why: "shape" },
      { t: "saved", q: "p2", n: 3 },
      { t: "refused", q: "p9", n: 4, why: "late" },
    ]);
    expect(shell.sent("host").filter((message) => message.t === "answered")).toEqual([{ t: "answered", q: "p1", seat: 1 }]);
  });

  it("the lock freezes every question on show, in `more` in the show's order; each phone's picture has its own answers", () => {
    const { shell, send } = pyramid();
    shell.frame("p1", { t: "answer", q: "p1", n: 1, given: list("Danube") });
    shell.frame("p1", { t: "answer", q: "p4", n: 2, given: list("Elbe") });
    shell.frame("p2", { t: "answer", q: "p2", n: 1, given: list("Rhine") });
    shell.frame("p2", { t: "answer", q: "p2", n: 2, given: null });
    send({ t: "lock", q: "p1" });
    const frozen = { q: "p1", by: { 1: list("Danube") }, more: [{ q: "p2", by: {} }, { q: "p3", by: {} }, { q: "p4", by: { 1: list("Elbe") } }] };
    expect(shell.sent("host").filter((message) => message.t === "answers")).toEqual([{ t: "answers", ...frozen }]);
    expect(shell.room.stored.room?.frozen).toEqual(frozen);
    const off = (q: string, given: Given | null) => ({ q, given, final: true });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { own: off("p1", list("Danube")), ownMore: [off("p2", null), off("p3", null), off("p4", list("Elbe"))] } });
    expect(shell.last("p2")).toMatchObject({ t: "picture", picture: { own: off("p1", null), ownMore: [off("p2", null), off("p3", null), off("p4", null)] } });
    const writes = shell.store.length;
    send({ t: "lock", q: "p2" });
    send({ t: "lock", q: "p1" });
    // A lock sent again, or of another question on that screen, gets the set the room froze — and writes nothing.
    expect(shell.sent("host").filter((message) => message.t === "answers")).toEqual([1, 2, 3].map(() => ({ t: "answers", ...frozen })));
    expect(shell.store.length).toBe(writes);
  });

  // Moni's game of 2026-12-25: the time ran out on the host's device, whose show then named only the first question;
  // the room took that as the screen's questions and froze the answers to that one alone.
  it("a show of the open question that names fewer questions changes its clock only: every answer stays and is frozen", () => {
    const { shell, send } = pyramid();
    const given = [list("Danube"), list("Danube", "Rhine"), list("Danube", "Rhine", "Elbe"), list("Danube", "Rhine", "Elbe", "Oder")];
    given.forEach((answer, index) => { shell.frame("p1", { t: "answer", q: `p${String(index + 1)}`, n: index + 1, given: answer }); });
    send({ t: "show", show: { at: "question", q: { ...asked(1), text: "Another text" }, clock: { run: false, leftMs: 0 } } });
    expect(shell.room.stored.room?.show).toEqual({ ...PYRAMID, clock: { run: false, leftMs: 0 } });
    expect(shell.last("p1")).toMatchObject({ t: "picture", picture: { state: "open", show: { more: [{ id: "p2" }, { id: "p3" }, { id: "p4" }] }, ownMore: [{ q: "p2" }, { q: "p3" }, { q: "p4" }] } });
    // A phone still answers any of them.
    shell.frame("p2", { t: "answer", q: "p4", n: 1, given: list("Vistula") });
    expect(shell.last("p2")).toEqual({ t: "saved", q: "p4", n: 1 });
    send({ t: "lock", q: "p1" });
    expect(shell.sent("host").filter((message) => message.t === "answers")).toEqual([{
      t: "answers", q: "p1", by: { 1: given[0] },
      more: [{ q: "p2", by: { 1: given[1] } }, { q: "p3", by: { 1: given[2] } }, { q: "p4", by: { 1: given[3], 2: list("Vistula") } }],
    }]);
    // Locked, the same: a show of the question names its questions as they were opened.
    send({ t: "show", show: { at: "question", q: asked(1), clock: null } });
    expect(shell.room.stored.room).toMatchObject({ state: "locked", show: PYRAMID });
  });

  it("a show of a question alone that names others later takes none: the questions of an opening are fixed", () => {
    const shell = makeShell();
    connectHost(shell);
    joinTeam(shell, "p1", "Lions", "banana-nerd");
    shell.frame("host", { t: "show", n: 1, show: { at: "question", q: asked(1), clock: null } });
    shell.frame("host", { t: "show", n: 2, show: PYRAMID });
    expect(shell.room.stored.room?.show).toEqual({ at: "question", q: asked(1), clock: null });
    shell.frame("p1", { t: "answer", q: "p2", n: 1, given: list("Rhine") });
    expect(shell.last("p1")).toEqual({ t: "refused", q: "p2", n: 1, why: "late" });
  });

  it("while open a phone's picture gives the answers it gave, and the host's picture counts a seat that answered any", () => {
    const { shell } = pyramid();
    shell.frame("p2", { t: "answer", q: "p3", n: 1, given: list("Oder") });
    shell.step({ type: "opened", conn: "p2b" });
    shell.frame("p2b", { t: "back", seat: 2, token: shell.tokens[1] ?? "", n: 1 });
    const picture = shell.last("p2b");
    expect(picture).toMatchObject({ t: "picture", picture: { ownMore: [{ q: "p3", given: list("Oder"), final: false }] } });
    expect(picture?.t === "picture" && picture.picture.own).toBeUndefined();
    connectHost(shell, "host2");
    expect(shell.sent("host2").find((message) => message.t === "room")).toMatchObject({ picture: { open: { q: "p1", answered: [2] } } });
  });

  it("a socket closing before the lock writes all its answers to its seat in one row; they are frozen from there", () => {
    const { shell, send } = pyramid();
    shell.frame("p1", { t: "answer", q: "p2", n: 1, given: list("Rhine") });
    shell.frame("p1", { t: "answer", q: "p1", n: 2, given: list("Danube") });
    const before = rowsWritten(shell.store);
    shell.step({ type: "closed", conn: "p1" });
    expect(rowsWritten(shell.store) - before).toBe(1);
    expect(shell.room.stored.seats[1]?.saved.map((held) => held.q)).toEqual(["p1", "p2"]);
    send({ t: "lock", q: "p1" });
    expect(shell.room.stored.room?.frozen).toMatchObject({ by: { 1: list("Danube") }, more: [{ q: "p2", by: { 1: list("Rhine") } }, { q: "p3" }, { q: "p4" }] });
  });

  it("a new screen opens empty: the answers of the last one do not count", () => {
    const { shell, send } = pyramid();
    shell.frame("p1", { t: "answer", q: "p2", n: 1, given: list("Rhine") });
    send({ t: "show", show: { at: "wait" } });
    send({ t: "show", show: PYRAMID });
    send({ t: "lock", q: "p1" });
    expect(shell.room.stored.room?.frozen?.more?.[0]).toEqual({ q: "p2", by: {} });
  });
});
