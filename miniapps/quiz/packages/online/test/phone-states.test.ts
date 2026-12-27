// @vitest-environment jsdom
// The phone page /join after it joined (SPEC O2, O7, O8, B5; online ARCHITECTURE §6 "A phone reloads", §7): back in its
// seat after a reload, the connection lost and found again (P7), removed by the host (P8a), the game over or the room
// gone (P8b), waiting and a question's header with the room's clock, another screen took the team, and the one reload
// for a room of a newer version.
import { PROTOCOL, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JOIN_KEY, RELOAD_KEY } from "../src/phone/storage.ts";
import { closePages, openPage, press, settle, titleOf, typeInto } from "./phone-page.ts";
import { PhoneRoom, ROOM_PIN } from "./phone-room.ts";

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  closePages();
  vi.useRealTimers();
});

const banner = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>(".join-banner");
const body = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>(".join-body");

/** A page whose team "Owls" joined the room with the duck. */
async function joined(room: PhoneRoom, hash = `#${ROOM_PIN}`): Promise<ReturnType<typeof openPage>> {
  const opened = openPage(room, { hash });
  await settle(room);
  typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  opened.root.querySelector<HTMLButtonElement>(".join-hero:nth-child(6)")?.click();
  press(opened.root, "Join the game");
  await settle(room);
  return opened;
}

/** The page is closed and opened again, as a reload does: the same phone's storage, a new page. */
async function reload(room: PhoneRoom, hash = `#${ROOM_PIN}`): Promise<ReturnType<typeof openPage>> {
  closePages();
  await settle(room);
  const opened = openPage(room, { hash });
  await settle(room);
  return opened;
}

describe("coming back (a reload)", () => {
  it("takes the same seat again: no second team, the lobby as it was", async () => {
    const room = new PhoneRoom();
    await joined(room);
    const { root } = await reload(room);
    expect(room.sent("join")).toHaveLength(1);
    expect(room.sent("back")).toEqual([expect.objectContaining({ seat: 1, token: "T000000000000000000001" })]);
    expect(room.seats()).toEqual([{ seat: 1, name: "Owls", hero: "duck" }]);
    expect(titleOf(root)).toBe("You're in the game");
    expect(root.querySelector(".join-team")?.textContent).toBe("Owls");
  });

  it("comes back with no PIN in the address too, and shows the room's PIN-less screens meanwhile", async () => {
    const room = new PhoneRoom();
    await joined(room);
    closePages();
    await settle(room);
    const { root } = openPage(room);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
    expect(titleOf(root)).toBe("Connecting…");
    await settle(room);
    expect(titleOf(root)).toBe("You're in the game");
  });

  it("asks the room of a new game's QR code; the seat of the last one is kept until the new room seats the team", async () => {
    const room = new PhoneRoom();
    await joined(room);
    const { root } = await reload(room, "#111222");
    expect(localStorage.getItem(JOIN_KEY)).toContain(ROOM_PIN);
    expect(room.sockets.at(-1)?.url).toContain("/rooms/111222/");
    expect(titleOf(root)).toBe("Your team");
    typeInto(root.querySelector<HTMLInputElement>("input[name=team]"), "Cats");
    press(root, "Join the game");
    await settle(room);
    expect(localStorage.getItem(JOIN_KEY)).toContain("111222");
    expect(localStorage.getItem(JOIN_KEY)).not.toContain(ROOM_PIN);
  });

  it("ignores a kept seat whose room has outlived its life, and a broken one", async () => {
    const room = new PhoneRoom();
    localStorage.setItem(JOIN_KEY, JSON.stringify({ pin: ROOM_PIN, seat: 1, token: "T000000000000000000001", until: 1 }));
    const first = openPage(room);
    await settle(room);
    expect(localStorage.getItem(JOIN_KEY)).toBeNull();
    expect(titleOf(first.root)).toBe("Join the game");
    closePages();
    localStorage.setItem(JOIN_KEY, "{not json");
    const second = openPage(room);
    await settle(room);
    expect(localStorage.getItem(JOIN_KEY)).toBeNull();
    expect(titleOf(second.root)).toBe("Join the game");
    expect(room.sockets).toHaveLength(0);
  });
});

describe("the connection (P7)", () => {
  it("dims the screen under a banner while the socket is lost, and comes back to the same seat", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    expect(banner(root)?.hidden).toBe(true);
    room.drop(0);
    await settle(room);
    expect(banner(root)?.hidden).toBe(false);
    expect(banner(root)?.textContent).toContain("The connection dropped. Reconnecting…");
    expect(banner(root)?.textContent).toContain("Your team stays in the room.");
    expect(body(root)?.hasAttribute("inert")).toBe(true);
    expect(titleOf(root)).toBe("You're in the game");
    await vi.advanceTimersByTimeAsync(30_000);
    await settle(room);
    expect(room.sent("back")).toHaveLength(1);
    expect(banner(root)?.hidden).toBe(true);
    expect(body(root)?.hasAttribute("inert")).toBe(false);
    expect(room.seats()).toHaveLength(1);
  });

  it("says the room cannot be reached while the PIN is asked", async () => {
    const room = new PhoneRoom();
    const { root } = openPage(room);
    await settle(room);
    typeInto(root.querySelector<HTMLInputElement>("input[name=pin]"), ROOM_PIN);
    press(root, "Join");
    // The socket fails before the room took it (the room is never let through: it stays out of reach).
    room.sockets[0]?.drop(1006);
    await vi.advanceTimersByTimeAsync(0);
    expect(root.querySelector(".join-error")?.textContent).toBe("No connection to the room. Check your internet — we keep trying.");
  });
});

describe("removed (P8a), the end (P8b), another screen", () => {
  it("says the host removed the team, forgets the seat, and joins again as a new team", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.host({ t: "seat", seat: 1, remove: true });
    await settle(room);
    expect(titleOf(root)).toBe("The quizmaster removed your team");
    expect(root.querySelector(".join-team")).toBeNull();
    expect(localStorage.getItem(JOIN_KEY)).toBeNull();
    press(root, "Join again");
    await settle(room);
    expect(titleOf(root)).toBe("Your team");
    expect(room.sent("back")).toHaveLength(0);
  });

  it("thanks the team at the end, and says when the room closes", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "end" });
    await settle(room);
    expect(titleOf(root)).toBe("The game is over");
    expect(root.querySelector(".join-text")?.textContent).toContain("within 30 minutes");
    expect(root.querySelector<HTMLAnchorElement>("a.join-button")?.getAttribute("href")).toBe("/");
    room.host({ t: "close" });
    await settle(room);
    expect(root.querySelector(".join-text")?.textContent).toContain("The room is closed");
    expect(localStorage.getItem(JOIN_KEY)).toBeNull();
  });

  it("says the game is over when the room's life ends", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.expire();
    await settle(room);
    expect(titleOf(root)).toBe("The game is over");
    expect(root.querySelector(".join-text")?.textContent).toContain("The room is closed");
    expect(localStorage.getItem(JOIN_KEY)).toBeNull();
  });

  it("says the room is gone when a reload finds no room for the kept seat", async () => {
    const room = new PhoneRoom();
    await joined(room);
    room.room = { ...room.room, stored: { ...room.room.stored, room: null } };
    const { root } = await reload(room);
    expect(titleOf(root)).toBe("The game is over");
    expect(root.querySelector("input[name=pin]")).toBeNull();
    expect(localStorage.getItem(JOIN_KEY)).toBeNull();
  });

  it("tells the first phone when the team came back on another one, and keeps the seat", async () => {
    const room = new PhoneRoom();
    const first = await joined(room);
    const kept = localStorage.getItem(JOIN_KEY);
    const second = openPage(room);
    await settle(room);
    expect(titleOf(second.root)).toBe("You're in the game");
    expect(titleOf(first.root)).toBe("Your team plays on another screen");
    expect(localStorage.getItem(JOIN_KEY)).toBe(kept);
  });
});

describe("the game (waiting, a question)", () => {
  it("waits between questions, and shows a question's number, words and the room's clock", async () => {
    const room = new PhoneRoom();
    const { root, clock } = await joined(room);
    room.show({ at: "wait" });
    await settle(room);
    expect(titleOf(root)).toBe("The quiz goes on in a moment");
    room.show({ at: "question", q: { id: "q3", no: 3, of: 10, text: "What is the capital of Bulgaria?", type: "open" }, clock: { run: true, leftMs: 20_000 } });
    await settle(room);
    expect(root.querySelector(".join-q-meta")?.textContent).toContain("Question 3 of 10");
    expect(titleOf(root)).toBe("What is the capital of Bulgaria?");
    const timer = root.querySelector<HTMLElement>("[role=timer]");
    expect(timer?.textContent).toBe("20");
    clock.now += 16_000;
    await vi.advanceTimersByTimeAsync(250);
    expect(timer?.textContent).toBe("4");
    expect(timer?.getAttribute("aria-label")).toBe("4 seconds left");
    expect(timer?.hasAttribute("data-low")).toBe(true);
    // Under the words, the pad of the question's kind (test/phone-pads.test.ts): a written answer's field.
    expect(root.querySelector<HTMLInputElement>("input#join-answer")?.labels?.[0]?.textContent).toBe("Your answer");
  });

  it("hides the clock of a question shown without one", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    room.show({ at: "question", q: { id: "q1", no: 1, of: 2, text: "Two?", type: "number" }, clock: null });
    await settle(room);
    expect(root.querySelector<HTMLElement>("[role=timer]")?.hidden).toBe(true);
  });
});

describe("a room of another version (B5)", () => {
  it("reloads once into the newer page, and asks for a reload by hand the second time", async () => {
    const room = new PhoneRoom();
    const first = openPage(room, { hash: `#${ROOM_PIN}` });
    await settle(room);
    room.sockets[0]?.hear(wrapFrame({ t: "bye", why: "version" }));
    expect(first.replace).toHaveBeenCalledWith(`/join/?v=${String(PROTOCOL)}#${ROOM_PIN}`);
    expect(sessionStorage.getItem(RELOAD_KEY)).toBe("1");
    const second = await reload(room);
    room.sockets.at(-1)?.hear(wrapFrame({ t: "bye", why: "version" }));
    await settle(room);
    expect(second.replace).not.toHaveBeenCalled();
    expect(titleOf(second.root)).toBe("This page is out of date");
  });

  it("speaks the version before its own to an older room, on a new socket", async () => {
    const room = new PhoneRoom();
    const { root } = openPage(room, { hash: `#${ROOM_PIN}` });
    await settle(room);
    room.sockets[0]?.hear(wrapFrame({ t: "bye", why: "version" }, PROTOCOL - 1));
    await settle(room);
    expect(room.sockets).toHaveLength(2);
    const spoken = room.sockets[1]?.sent.map((text) => (JSON.parse(text) as { v: number }).v);
    expect(spoken).toEqual([PROTOCOL - 1]);
    expect(titleOf(root)).toBe("Your team");
  });

  it("clears the reload mark once the page is in its room", async () => {
    const room = new PhoneRoom();
    sessionStorage.setItem(RELOAD_KEY, "1");
    await joined(room);
    expect(sessionStorage.getItem(RELOAD_KEY)).toBeNull();
  });
});
