// The phone page's pure parts: the address (a PIN from a scanned QR code, the digits typed, the PIN as the big screen
// groups it, the one reload's address), its three languages (the same keys in each, one loaded at a time), the screen
// for each state of the room and the page, the name's counter and the hero picker's rules.
import { HERO_COUNT, NAME_MAX, PROTOCOL, type PhoneModel, type PhonePicture, phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { HERO_IDS } from "@simeonts/quizzard-quiz-player/mascots";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { digitsOf, groupPin, pinOfHash, reloadAddress } from "../src/phone/address.ts";
import { bg } from "../src/phone/i18n/bg.ts";
import { de } from "../src/phone/i18n/de.ts";
import { en } from "../src/phone/i18n/en.ts";
import { browserLang, fill, loadTexts } from "../src/phone/i18n/index.ts";
import { type PageState, type Screen, screenKey, screenOf } from "../src/phone/screen.ts";
import { heroToPick, takenByOthers } from "../src/phone/views/heroes.ts";
import { nameLength } from "../src/phone/views/team.ts";

describe("the address", () => {
  it("reads the PIN after `#`, with the spaces, dashes and escapes a QR code or a person may add", () => {
    expect(pinOfHash("#482913")).toBe("482913");
    expect(pinOfHash("#482%20913")).toBe("482913");
    expect(pinOfHash("#482-913")).toBe("482913");
    expect(pinOfHash("")).toBeNull();
    expect(pinOfHash("#48291")).toBeNull();
    expect(pinOfHash("#4829134")).toBeNull();
    expect(pinOfHash("#abc%")).toBeNull();
  });

  it("never throws on any hash, and a PIN it reads is six digits", () => {
    fc.assert(fc.property(fc.string(), (hash) => {
      const pin = pinOfHash(hash);
      expect(pin === null || /^\d{6}$/.test(pin)).toBe(true);
    }));
  });

  it("keeps only the first six digits of whatever is typed or pasted, and groups them as the big screen does", () => {
    fc.assert(fc.property(fc.string(), (typed) => {
      const digits = digitsOf(typed);
      expect(digits).toMatch(/^\d{0,6}$/);
      expect(groupPin(digits).replace(" ", "")).toBe(digits);
    }));
    expect(digitsOf("PIN: 482 913 77")).toBe("482913");
    expect(groupPin("482913")).toBe("482 913");
    expect(groupPin("482")).toBe("482");
  });

  it("reloads into a fresh copy of the page with the PIN kept", () => {
    expect(reloadAddress("/join/", 2, "482913")).toBe("/join/?v=2#482913");
  });
});

describe("the languages", () => {
  it("has the same keys and the same marks in every language", () => {
    const marks = (text: string): string[] => [...text.matchAll(/\{\w+\}/g)].map(([mark]) => mark).sort();
    for (const texts of [bg, de]) {
      expect(Object.keys(texts).sort()).toEqual(Object.keys(en).sort());
      for (const [key, text] of Object.entries(en)) expect(marks(texts[key as keyof typeof en]), key).toEqual(marks(text));
    }
  });

  it("loads one language as asked, and picks the browser's first one the page has", async () => {
    expect(await loadTexts("bg")).toBe(bg);
    expect(browserLang(["fr-FR", "de-CH", "bg"])).toBe("de");
    expect(browserLang(["BG"])).toBe("bg");
    expect(browserLang(["fr"])).toBe("en");
    expect(browserLang([])).toBe("en");
  });

  it("fills the marks it is given and leaves the others", () => {
    expect(fill("Room {pin} of {who}", { pin: "482 913" })).toBe("Room 482 913 of {who}");
    expect(fill(en["question.where"], { no: 3, of: 10 })).toBe("Question 3 of 10");
  });

  it("says the round is over before its answers, with no word of pens or phones (Moni 2026-12-17)", () => {
    expect([en["answers.title"], bg["answers.title"], de["answers.title"]]).toEqual(["The round is over", "Край на рунда", "Die Runde ist vorbei"]);
    expect(fill(bg["answers.next"], { round: "История (8 въпроса)" })).toBe("След отговорите: История (8 въпроса)");
    expect(fill(bg["score.next"], { round: fill(bg["next.round"], { no: 3, of: 4 }) })).toBe("Следва: Рунд 3/4");
  });

  it("writes Bulgarian as the mock-ups do (the polite plural)", () => {
    expect(bg["pin.title"]).toBe("Влезте в играта");
    expect(bg["team.taken"]).toBe("Зает");
    expect(bg["removed.title"]).toBe("Водещият премахна отбора ви");
  });
});

describe("the screen", () => {
  const page = (model: Partial<PhoneModel>, own: Partial<Omit<PageState, "model">> = {}): PageState => ({
    model: { ...phoneStart(), ...model }, room: "482913", away: false, hadSeat: false, pinError: null, teamError: null, editing: false, viewed: null, ...own,
  });
  const picture = (show: PhonePicture["show"]): PhonePicture => ({ v: PROTOCOL, state: "open", now: 0, lang: "en", name: "Owls", hero: "duck", n: 0, show, ends: null });
  const lobby: NonNullable<PhoneModel["lobby"]> = { t: "lobby", lang: "en", taken: [], state: "lobby" };

  it("asks for the PIN, then waits for the room, then asks for the team", () => {
    expect(screenOf(page({}, { room: null, pinError: "short" }))).toEqual({ kind: "pin", error: "short", busy: false });
    expect(screenOf(page({}))).toEqual({ kind: "pin", error: null, busy: true });
    expect(screenOf(page({}, { away: true }))).toEqual({ kind: "pin", error: "offline", busy: true });
    expect(screenOf(page({ lobby }))).toEqual({ kind: "team", edit: false, late: false, error: null, busy: false });
    expect(screenOf(page({ lobby: { ...lobby, state: "open" } }))).toMatchObject({ kind: "team", late: true });
    expect(screenOf(page({ lobby, link: "joining" }))).toMatchObject({ kind: "team", busy: true });
    expect(screenOf(page({ seat: 1, token: "T000000000000000000001" }))).toEqual({ kind: "connecting" });
  });

  it("shows the room's picture, dimmed while the link is not on, and the team form while it edits", () => {
    expect(screenOf(page({ link: "on", picture: picture({ at: "lobby" }) }))).toEqual({ kind: "lobby", lost: false });
    expect(screenOf(page({ link: "back", picture: picture({ at: "wait" }) }))).toEqual({ kind: "wait", lost: true });
    expect(screenOf(page({ link: "on", picture: picture({ at: "end" }) }))).toEqual({ kind: "end", mine: null, of: 0, lost: false });
    expect(screenOf(page({ link: "on", picture: picture({ at: "lobby" }) }, { editing: true }))).toMatchObject({ kind: "team", edit: true });
    expect(screenOf(page({ link: "back", picture: picture({ at: "lobby" }) }, { editing: true }))).toEqual({ kind: "lobby", lost: true });
  });

  it("says goodbye for each reason the room gives", () => {
    const bye = (why: NonNullable<PhoneModel["bye"]>, hadSeat = false): Screen["kind"] => screenOf(page({ bye: why }, { hadSeat })).kind;
    expect(screenOf(page({ bye: "none" }))).toEqual({ kind: "pin", error: "wrong", busy: false });
    expect(bye("none", true)).toBe("gone");
    expect(bye("removed")).toBe("removed");
    expect(bye("ended")).toBe("gone");
    expect(bye("expired")).toBe("gone");
    expect(bye("replaced")).toBe("replaced");
    expect(bye("version")).toBe("outdated");
    expect(screenOf(page({ bye: "busy" }))).toMatchObject({ kind: "team", error: "full" });
  });

  it("is the same screen while only what changes in place changes", () => {
    expect(screenKey({ kind: "team", edit: false, late: true, error: "taken", busy: true })).toBe(screenKey({ kind: "team", edit: false, late: false, error: null, busy: false }));
    expect(screenKey({ kind: "team", edit: true, late: false, error: null, busy: false })).not.toBe("team");
    expect(screenKey({ kind: "lobby", lost: true })).toBe(screenKey({ kind: "lobby", lost: false }));
  });
});

describe("the name and the heroes", () => {
  it("counts the name as the room keeps it: trimmed, characters as people see them", () => {
    expect(nameLength("  Owls  ")).toBe(4);
    expect(nameLength("👨‍👩‍👧 Lions")).toBe(7);
    expect(nameLength("   ")).toBe(0);
    expect(nameLength("x".repeat(NAME_MAX + 5))).toBe(NAME_MAX);
  });

  it("marks other teams' heroes, never the team's own, and none once every hero is taken", () => {
    expect(takenByOthers(["duck", "alien"], "duck")).toEqual(["alien"]);
    expect(takenByOthers(["duck", "alien"], null)).toEqual(["duck", "alien"]);
    expect(takenByOthers(HERO_IDS, null)).toEqual([]);
    expect(HERO_IDS).toHaveLength(HERO_COUNT);
  });

  it("keeps the picked hero while it is free, else picks the first free one", () => {
    expect(heroToPick("duck", ["alien"])).toBe("duck");
    expect(heroToPick("duck", ["duck"])).toBe(HERO_IDS[0]);
    expect(heroToPick(null, [HERO_IDS[0] ?? ""])).toBe(HERO_IDS[1]);
  });
});
