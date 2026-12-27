// @vitest-environment jsdom
// A room's link at the other end (Moni 2026-12-27): a seat kept for one room and the link of another, a link tapped
// while the page is open, an old invitation tapped by mistake — it must not cost a team its game — and the quizmaster
// who opens the link on the device that runs the game.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JOIN_KEY } from "../src/phone/storage.ts";
import { type PageOptions, type TestPage, closePages, openPage, press, settle, titleOf, typeInto } from "./phone-page.ts";
import { PhoneRoom, ROOM_PIN } from "./phone-room.ts";

const OTHER = "111222";

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  closePages();
  vi.useRealTimers();
});

/** Opens the page on a room. */
async function opened(room: PhoneRoom, options: PageOptions = {}): Promise<TestPage> {
  const page = openPage(room, options);
  await settle(room);
  return page;
}

/** A page whose team "Owls" joined the room. */
async function joined(room: PhoneRoom): Promise<TestPage> {
  const page = await opened(room, { hash: `#${ROOM_PIN}` });
  typeInto(page.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  press(page.root, "Join the game");
  await settle(room);
  return page;
}

const keptPin = (): unknown => (JSON.parse(localStorage.getItem(JOIN_KEY) ?? "{}") as { pin?: unknown }).pin;
const lastRoom = (room: PhoneRoom): string | undefined => /\/rooms\/(\d+)\//.exec(room.sockets.at(-1)?.url ?? "")?.[1];

describe("an old invitation tapped by mistake (its room is gone)", () => {
  it("says there is no such room, keeps the team's seat in its own game, and its PIN brings the team back", async () => {
    const room = new PhoneRoom();
    await joined(room);
    closePages();
    await settle(room);
    // The old room's sockets reach a room that is over; every other PIN reaches the team's own.
    const gone = new PhoneRoom();
    gone.expire();
    const ownSocket = room.createSocket;
    Object.assign(room, { createSocket: (url: string) => (url.includes(OTHER) ? gone : { createSocket: ownSocket }).createSocket(url) });
    const { root } = openPage(room, { hash: `#${OTHER}` });
    await settle(room);
    await settle(gone);
    expect(root.querySelector(".join-error")?.textContent).toBe("There is no room with this PIN. Check the digits on the big screen.");
    expect(keptPin()).toBe(ROOM_PIN);
    typeInto(root.querySelector<HTMLInputElement>("input[name=pin]"), ROOM_PIN);
    press(root, "Join");
    await settle(room);
    expect(titleOf(root)).toBe("You're in the game");
    expect(room.seats()).toEqual([expect.objectContaining({ seat: 1, name: "Owls" })]);
  });
});

describe("a link tapped while the page is open (only the # of the address differs)", () => {
  it("goes to the other room; the seat kept for the first one stays", async () => {
    const room = new PhoneRoom();
    const { page } = await joined(room);
    page.followHash(`#${OTHER}`);
    await settle(room);
    expect(lastRoom(room)).toBe(OTHER);
    expect(keptPin()).toBe(ROOM_PIN);
  });

  it("changes nothing for the room the page is in, nor for a hash with no PIN in it", async () => {
    const room = new PhoneRoom();
    const { page, root } = await joined(room);
    const sockets = room.sockets.length;
    for (const hash of [`#${ROOM_PIN}`, "", "#hello", "#12345"]) page.followHash(hash);
    await settle(room);
    expect(room.sockets).toHaveLength(sockets);
    expect(titleOf(root)).toBe("You're in the game");
  });

  it("opens the room from the PIN screen", async () => {
    const room = new PhoneRoom();
    const { page, root } = await opened(room);
    expect(titleOf(root)).toBe("Join the game");
    page.followHash(`#${ROOM_PIN}`);
    await settle(room);
    expect(titleOf(root)).toBe("Your team");
  });
});

describe("the room's link on the device that runs the game", () => {
  /** Saves a game as Quizzes does. */
  const hosted = (online: unknown): void => { localStorage.setItem("quizzard-quiz:v1:game.quiz-1", JSON.stringify({ v: 1, online })); };

  it("says so, and goes back to the game", async () => {
    hosted({ pin: ROOM_PIN, key: "k" });
    const back = vi.fn();
    const { root } = await opened(new PhoneRoom(), { hash: `#${ROOM_PIN}`, back });
    expect(titleOf(root)).toBe("Your team");
    expect(root.querySelector(".join-host")?.textContent).toContain("You run this game on this device. It is saved.");
    press(root, "Back to the game");
    expect(back).toHaveBeenCalledOnce();
  });

  it("offers no way back in a tab of its own", async () => {
    hosted({ pin: ROOM_PIN, key: "k" });
    const { root } = await opened(new PhoneRoom(), { hash: `#${ROOM_PIN}` });
    expect(root.querySelector(".join-host")).not.toBeNull();
    expect(root.querySelector(".join-host button")).toBeNull();
  });

  it("says nothing on a team's phone: no game, another room's, one whose room is closed, a broken one", async () => {
    for (const save of [() => undefined, () => { hosted({ pin: OTHER, key: "k" }); }, () => { hosted({ pin: ROOM_PIN }); }, () => { localStorage.setItem("quizzard-quiz:v1:game.quiz-1", "{no"); }]) {
      save();
      const { root } = await opened(new PhoneRoom(), { hash: `#${ROOM_PIN}` });
      expect(titleOf(root)).toBe("Your team");
      expect(root.querySelector(".join-host")).toBeNull();
      closePages();
    }
  });
});
