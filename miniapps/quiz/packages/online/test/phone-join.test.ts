// @vitest-environment jsdom
// The phone page /join against a room run by online-core's own `roomStep` (SPEC O2, B7; online ARCHITECTURE §6 step 2):
// the PIN typed or from the address, a wrong PIN, the team's name and hero, heroes taken by other teams — live —, a hero
// taken a moment before, the lobby and changing name or hero there, a full room, and a team that joins late.
import { HOST_FRAME_MAX_BYTES, NAME_MAX, ROOM_LIFETIME_MS } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOK_EVERY_MS } from "../src/phone/index.ts";
import { JOIN_KEY } from "../src/phone/storage.ts";
import { WALL, closePages, openPage, press, settle, titleOf, typeInto } from "./phone-page.ts";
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

const pinField = (root: HTMLElement): HTMLInputElement | null => root.querySelector<HTMLInputElement>("input[name=pin]");
const nameField = (root: HTMLElement): HTMLInputElement | null => root.querySelector<HTMLInputElement>("input[name=team]");
const hero = (root: HTMLElement, name: string): HTMLButtonElement | undefined => [...root.querySelectorAll<HTMLButtonElement>(".join-hero")].find((button) => button.querySelector("[data-hero]")?.getAttribute("data-hero") === name);

/** A page on the team screen of the room, by the address's PIN, on a phone of its own (no seat kept by another page). */
async function onTeamScreen(room: PhoneRoom, languages: readonly string[] = ["en"]): Promise<ReturnType<typeof openPage>> {
  localStorage.clear();
  const opened = openPage(room, { hash: `#${ROOM_PIN}`, languages });
  await settle(room);
  return opened;
}

/** A page whose team joined with a name and a hero. */
async function joined(room: PhoneRoom, name: string, heroId: string): Promise<ReturnType<typeof openPage>> {
  const opened = await onTeamScreen(room);
  typeInto(nameField(opened.root), name);
  hero(opened.root, heroId)?.click();
  press(opened.root, "Join the game");
  await settle(room);
  return opened;
}

describe("the PIN (P1, P1b)", () => {
  it("starts on the PIN in the browser's language, groups the digits and asks for all six", async () => {
    const room = new PhoneRoom();
    const { root, languages } = openPage(room, { languages: ["de-AT", "en"] });
    await settle(room);
    expect(languages).toEqual(["de"]);
    expect(titleOf(root)).toBe("Ins Spiel einsteigen");
    typeInto(pinField(root), "48-29");
    expect(pinField(root)?.value).toBe("482 9");
    press(root, "Einsteigen");
    await settle(room);
    expect(root.querySelector(".join-error")?.textContent).toBe("Geben Sie alle 6 Ziffern der PIN ein.");
    expect(pinField(root)?.getAttribute("aria-invalid")).toBe("true");
    expect(room.sockets).toHaveLength(0);
  });

  it("asks the room for a typed PIN, puts it in the address, and lands on the team screen", async () => {
    const room = new PhoneRoom("bg");
    const { root, showPin, languages } = openPage(room);
    await settle(room);
    typeInto(pinField(root), "482 913 7");
    expect(pinField(root)?.value).toBe("482 913");
    press(root, "Join");
    expect(root.querySelector(".join-actions button")?.textContent).toBe("Connecting…");
    await settle(room);
    expect(showPin).toHaveBeenCalledWith(ROOM_PIN);
    expect(room.sockets[0]?.url).toBe(`ws://localhost:8787/rooms/${ROOM_PIN}/socket`);
    expect(room.sent("look")).toHaveLength(1);
    expect(languages).toEqual(["en", "bg"]);
    expect(titleOf(root)).toBe("Вашият отбор");
    expect(root.querySelector(".join-kicker")?.textContent).toBe("Стая 482 913");
  });

  it("says there is no such room (P1b), and a new PIN typed clears it", async () => {
    const room = new PhoneRoom();
    const { root } = openPage(room);
    await settle(room);
    typeInto(pinField(root), "482931");
    // The room behind another PIN does not exist: its first frame is the room's bye.
    room.room = { ...room.room, stored: { ...room.room.stored, room: null } };
    press(root, "Join");
    await settle(room);
    expect(root.querySelector(".join-error")?.textContent).toBe("There is no room with this PIN. Check the digits on the big screen.");
    expect(pinField(root)?.getAttribute("aria-invalid")).toBe("true");
    typeInto(pinField(root), "48293");
    expect(root.querySelector(".join-error")?.textContent).toBe("");
    expect(titleOf(root)).toBe("Join the game");
  });

  it("goes straight to the team screen with the PIN of a scanned QR code", async () => {
    const room = new PhoneRoom();
    const { root } = await onTeamScreen(room);
    expect(titleOf(root)).toBe("Your team");
    expect(pinField(root)).toBeNull();
    expect(room.sent("look")).toHaveLength(1);
  });

  it("reads frames up to the host's frame size (the room relays the host's questions)", () => {
    expect(HOST_FRAME_MAX_BYTES).toBeGreaterThanOrEqual(16_384);
  });
});

describe("the team's name and hero (P2)", () => {
  it("counts the name as the room keeps it, cuts a longer one, and asks for a name", async () => {
    const room = new PhoneRoom();
    const { root } = await onTeamScreen(room);
    typeInto(nameField(root), "  Бирени детективи  ");
    expect(root.querySelector(".join-field-foot")?.textContent).toContain("16/40");
    typeInto(nameField(root), "x".repeat(NAME_MAX + 9));
    expect(nameField(root)?.value).toHaveLength(NAME_MAX);
    typeInto(nameField(root), "   ");
    press(root, "Join the game");
    expect(root.querySelector(".join-error")?.textContent).toBe("Type your team's name.");
    expect(room.sent("join")).toHaveLength(0);
  });

  it("joins with the name and hero, keeps the seat, and waits in the lobby (P3)", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room, "Owls", "duck");
    expect(room.seats()).toEqual([{ seat: 1, name: "Owls", hero: "duck" }]);
    expect(titleOf(root)).toBe("You're in the game");
    expect(root.querySelector(".join-team")?.textContent).toBe("Owls");
    expect(root.querySelector(".join-figure [data-still]")?.getAttribute("data-still")).toBe("duck");
    expect(JSON.parse(localStorage.getItem(JOIN_KEY) ?? "null")).toEqual({ pin: ROOM_PIN, seat: 1, token: "T000000000000000000001", until: WALL + ROOM_LIFETIME_MS });
  });

  it("picks the first free hero by itself and marks heroes other teams have as taken", async () => {
    const room = new PhoneRoom();
    await joined(room, "Owls", "wizard");
    const { root } = await onTeamScreen(room);
    const wizard = hero(root, "wizard");
    expect(wizard?.disabled).toBe(true);
    expect(wizard?.textContent).toBe("Taken");
    expect(wizard?.getAttribute("aria-label")).toBe("Quizmage — taken");
    expect(hero(root, "banana-nerd")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("updates the taken heroes while the team picks (the room is asked again)", async () => {
    const room = new PhoneRoom();
    const first = await onTeamScreen(room);
    expect(hero(first.root, "duck")?.disabled).toBe(false);
    await joined(room, "Lions", "duck");
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS);
    await settle(room);
    expect(hero(first.root, "duck")?.disabled).toBe(true);
    expect(nameField(first.root)).toBe(first.root.querySelector("input[name=team]"));
  });

  it("says when another team took the hero a moment before, and picks a free one", async () => {
    const room = new PhoneRoom();
    const first = await onTeamScreen(room);
    typeInto(nameField(first.root), "Owls");
    hero(first.root, "duck")?.click();
    await joined(room, "Lions", "duck");
    press(first.root, "Join the game");
    await settle(room);
    expect(first.root.querySelector(".join-error")?.textContent).toBe("Another team has just taken this hero — pick another one.");
    expect(hero(first.root, "duck")?.disabled).toBe(true);
    expect(hero(first.root, "wizard")?.getAttribute("aria-pressed")).toBe("true");
    press(first.root, "Join the game");
    await settle(room);
    expect(room.seats().map((seat) => seat.hero)).toEqual(["duck", "wizard"]);
  });

  it("joins a game that has started (B7), and says so first", async () => {
    const room = new PhoneRoom();
    room.show({ at: "wait" });
    const { root } = await onTeamScreen(room);
    expect(root.querySelector<HTMLElement>(".join-note")?.hidden).toBe(false);
    typeInto(nameField(root), "Late owls");
    press(root, "Join the game");
    await settle(room);
    expect(titleOf(root)).toBe("The quiz goes on in a moment");
  });

  it("says the room is full, and tries again on a new socket when asked", async () => {
    const room = new PhoneRoom();
    for (let team = 1; team <= 12; team += 1) await joined(room, `Team ${String(team)}`, "duck");
    const { root } = await onTeamScreen(room);
    typeInto(nameField(root), "Thirteenth");
    press(root, "Join the game");
    await settle(room);
    expect(root.querySelector(".join-error")?.textContent).toBe("The room is full: 12 teams are playing.");
    const sockets = room.sockets.length;
    press(root, "Join the game");
    await settle(room);
    expect(room.sockets.length).toBe(sockets + 1);
    expect(root.querySelector(".join-error")?.textContent).toBe("The room is full: 12 teams are playing.");
  });
});

describe("the lobby (P3)", () => {
  it("changes the name and hero in the lobby, and the bar follows", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room, "Owls", "duck");
    press(root, "Change name or hero");
    await settle(room);
    expect(nameField(root)?.value).toBe("Owls");
    expect(hero(root, "duck")?.disabled).toBe(false);
    typeInto(nameField(root), "Night owls");
    hero(root, "alien")?.click();
    press(root, "Save");
    await settle(room);
    expect(room.seats()).toEqual([{ seat: 1, name: "Night owls", hero: "alien" }]);
    expect(titleOf(root)).toBe("You're in the game");
    expect(root.querySelector(".join-team")?.textContent).toBe("Night owls");
  });

  it("cancels a change and keeps the team as it was", async () => {
    const room = new PhoneRoom();
    const { root } = await joined(room, "Owls", "duck");
    press(root, "Change name or hero");
    typeInto(nameField(root), "Nope");
    press(root, "Cancel");
    await settle(room);
    expect(titleOf(root)).toBe("You're in the game");
    expect(room.seats()[0]?.name).toBe("Owls");
  });
});
