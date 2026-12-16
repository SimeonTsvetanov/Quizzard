// @vitest-environment jsdom
// The edges of joining on /join (SPEC O2, O8, B5): a lobby that answers an earlier `look` arriving after "Join the game"
// was tapped is no refusal; "Join another game" from the end, a room gone, removed, or quietly from the lobby; "Reload"
// pressed again loads again; a pasted PIN with words before it; "Join the game" while the connection is down.
import { PROTOCOL, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOK_EVERY_MS } from "../src/phone/index.ts";
import { JOIN_KEY } from "../src/phone/storage.ts";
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

const ANOTHER = "Join another game";
const nameField = (root: HTMLElement): HTMLInputElement | null => root.querySelector<HTMLInputElement>("input[name=team]");
const pinField = (root: HTMLElement): HTMLInputElement | null => root.querySelector<HTMLInputElement>("input[name=pin]");
const heroButton = (root: HTMLElement, id: string): HTMLButtonElement | undefined => [...root.querySelectorAll<HTMLButtonElement>(".join-hero")].find((button) => button.querySelector(`[data-hero="${id}"]`) !== null);
const errorText = (root: HTMLElement): string => root.querySelector(".join-error")?.textContent ?? "";
const primary = (root: HTMLElement): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>(".join-actions [data-primary]");
const buttonLabels = (root: HTMLElement): string[] => [...root.querySelectorAll(".join-actions button, .join-actions a")].map((button) => button.textContent.trim());

/** A page on the team screen of the room, by the address's PIN. */
async function onTeamScreen(room: PhoneRoom): Promise<ReturnType<typeof openPage>> {
  const opened = openPage(room, { hash: `#${ROOM_PIN}` });
  await settle(room);
  return opened;
}

/** A page whose team "Owls" joined the room with the duck. */
async function joined(room: PhoneRoom): Promise<ReturnType<typeof openPage>> {
  const opened = await onTeamScreen(room);
  typeInto(nameField(opened.root), "Owls");
  heroButton(opened.root, "duck")?.click();
  press(opened.root, "Join the game");
  await settle(room);
  return opened;
}

describe("a lobby after „Join the game“ (the picker's `look` answered late)", () => {
  it("is no refusal while the hero asked for is free: no error, the hero kept, one seat for two taps", async () => {
    const room = new PhoneRoom();
    const { root } = await onTeamScreen(room);
    typeInto(nameField(root), "Owls");
    heroButton(root, "duck")?.click();
    press(root, "Join the game");
    // The room's answer to the picker's last `look`, sent before the tap, arrives first.
    room.sockets[0]?.hear(wrapFrame({ t: "lobby", lang: "en", taken: ["owl"], state: "lobby" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(errorText(root)).toBe("");
    expect(heroButton(root, "duck")?.getAttribute("aria-pressed")).toBe("true");
    expect(primary(root)?.getAttribute("aria-busy")).toBe("true");
    press(root, "Connecting…");
    const looks = room.sent("look").length;
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS);
    expect(room.sent("look")).toHaveLength(looks);
    await settle(room);
    expect(room.sent("join")).toHaveLength(1);
    expect(room.seats()).toEqual([{ seat: 1, name: "Owls", hero: "duck" }]);
    expect(titleOf(root)).toBe("You're in the game");
  });
});

describe("„Join another game“", () => {
  it("leaves a game that is over for the PIN screen, the kept seat forgotten and the address's PIN taken out", async () => {
    const room = new PhoneRoom();
    const { root, showPin } = await joined(room);
    room.show({ at: "end" });
    await settle(room);
    expect(titleOf(root)).toBe("The game is over");
    expect(buttonLabels(root)).toEqual(["Go to Quizmage", ANOTHER]);
    const sockets = room.sockets.length;
    press(root, ANOTHER);
    await settle(room);
    expect(titleOf(root)).toBe("Join the game");
    expect(pinField(root)?.value).toBe("");
    expect(localStorage.getItem(JOIN_KEY)).toBeNull();
    expect(showPin).toHaveBeenLastCalledWith("");
    expect(room.sockets.at(-1)?.closedWith).toBe(1000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(room.sockets).toHaveLength(sockets);
    // The game of the evening goes on for the room: the team was not taken out of it.
    expect(room.seats()).toHaveLength(1);
  });

  it("is there when the room is gone or the team was removed", async () => {
    const room = new PhoneRoom();
    const first = await joined(room);
    room.host({ t: "close" });
    await settle(room);
    // Closed before the end (Moni 2026-12-16): the phone says the quizmaster closed it, and how to join the next game.
    expect(titleOf(first.root)).toBe("The quizmaster closed the room");
    expect(buttonLabels(first.root)).toContain(ANOTHER);
    closePages();
    localStorage.clear();
    const other = new PhoneRoom();
    const second = await joined(other);
    other.host({ t: "seat", seat: 1, remove: true });
    await settle(other);
    expect(titleOf(second.root)).toBe("The quizmaster removed your team");
    expect(buttonLabels(second.root)).toEqual(["Join again", ANOTHER]);
    press(second.root, ANOTHER);
    expect(titleOf(second.root)).toBe("Join the game");
  });

  it("is a quiet link in the lobby: the team leaves the room, which frees its seat and hero", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room);
    expect(buttonLabels(root)).toEqual(["Change name or hero", ANOTHER]);
    expect(root.querySelector(".join-actions [data-quiet]")?.textContent).toBe(ANOTHER);
    press(root, ANOTHER);
    await settle(room);
    expect(room.sent("leave")).toHaveLength(1);
    expect(room.seats()).toEqual([]);
    expect(titleOf(root)).toBe("Join the game");
    expect(localStorage.getItem(JOIN_KEY)).toBeNull();
  });
});

describe("„Reload“ of a page out of date", () => {
  it("asks for the room's version at an address of its own each time, so a second press loads again", async () => {
    sessionStorage.setItem("quizzard:v1:join-reloaded", "1");
    const room = new PhoneRoom();
    const { root, replace } = await onTeamScreen(room);
    room.sockets[0]?.hear(wrapFrame({ t: "bye", why: "version" }, PROTOCOL + 1));
    await settle(room);
    expect(titleOf(root)).toBe("This page is out of date");
    press(root, "Reload");
    press(root, "Reload");
    expect(replace).toHaveBeenCalledTimes(2);
    const [first, second] = replace.mock.calls.map(([url]) => new URL(url, "https://quizmage.com"));
    for (const url of [first, second]) {
      expect(url?.pathname).toBe("/join/");
      expect(url?.searchParams.get("v")).toBe(String(PROTOCOL + 1));
      expect(url?.hash).toBe(`#${ROOM_PIN}`);
    }
    expect(first?.href).not.toBe(second?.href);
  });
});

describe("the PIN field", () => {
  it("takes a pasted PIN with words before it: no length cut before the digits are picked out", async () => {
    const room = new PhoneRoom();
    const { root } = openPage(room);
    await settle(room);
    const input = pinField(root);
    expect(input?.hasAttribute("maxlength")).toBe(false);
    typeInto(input, "PIN: 482 913");
    expect(input?.value).toBe("482 913");
    typeInto(input, "482913 777");
    expect(input?.value).toBe("482 913");
  });
});

describe("„Join the game“ while the connection is down", () => {
  it("says so on the team screen, keeps the button busy, and joins once the room is back", async () => {
    const room = new PhoneRoom();
    const { root } = await onTeamScreen(room);
    typeInto(nameField(root), "Owls");
    room.drop(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(errorText(root)).toBe("No connection to the room. Check your internet — we keep trying.");
    expect(primary(root)?.getAttribute("aria-busy")).toBe("true");
    expect(primary(root)?.textContent).toBe("Connecting…");
    press(root, "Connecting…");
    await vi.advanceTimersByTimeAsync(30_000);
    await settle(room);
    expect(room.seats()).toEqual([{ seat: 1, name: "Owls", hero: expect.any(String) as string }]);
    expect(titleOf(root)).toBe("You're in the game");
  });
});
