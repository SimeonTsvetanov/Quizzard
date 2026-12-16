// "Play online" in the creator (ON-05a): the beta switch from the address and on this device, what counts as a game
// played online, the note for each failed tap, and its words in every language.
import { describe, expect, it } from "vitest";
import { ONLINE_WORDS } from "../src/i18n/online.ts";
import { isOnlineSave, noteOf, switchFromAddress } from "../src/play/online-offer.ts";
import { ONLINE_SWITCH_KEY, readOnlineSwitch, writeOnlineSwitch } from "../src/storage/online-switch.ts";

/** The area's preferences over a plain map. */
function fakePrefs(start: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(start));
  return {
    data,
    prefs: {
      get: <T>(key: string, fallback: T): T => (data.has(key) ? (data.get(key) as T) : fallback),
      set: (key: string, value: unknown) => {
        data.set(key, value);
        return true;
      },
      remove: (key: string) => { data.delete(key); },
    },
  };
}

describe("the switch's flag in the address", () => {
  it.each([
    ["#/quiz?online=on", true],
    ["#/quiz?audience=1&online=off", false],
    ["#/quiz?online=yes", null],
    ["#/quiz", null],
    ["", null],
  ])("%s reads %s", (hash, expected) => {
    expect(switchFromAddress(hash)).toBe(expected);
  });
});

describe("the switch on this device", () => {
  it("is on until turned off, and on again leaves nothing stored", () => {
    const { data, prefs } = fakePrefs();
    expect(readOnlineSwitch(prefs)).toBe(true);
    writeOnlineSwitch(prefs, false);
    expect([readOnlineSwitch(prefs), data.get(ONLINE_SWITCH_KEY)]).toEqual([false, false]);
    writeOnlineSwitch(prefs, true);
    expect([readOnlineSwitch(prefs), data.size]).toEqual([true, 0]);
  });

  it("is off only for a stored false; a true kept from the beta stays on", () => {
    expect(readOnlineSwitch(fakePrefs({ [ONLINE_SWITCH_KEY]: true }).prefs)).toBe(true);
    expect(readOnlineSwitch(fakePrefs({ [ONLINE_SWITCH_KEY]: "false" }).prefs)).toBe(true);
    expect(readOnlineSwitch(fakePrefs({ [ONLINE_SWITCH_KEY]: 0 }).prefs)).toBe(true);
  });
});

describe("a game played online", () => {
  it("is a stored game with an online part", () => {
    expect(isOnlineSave({ index: 3, online: { pin: "123456" } })).toBe(true);
    expect(isOnlineSave({ index: 3 })).toBe(false);
    expect(isOnlineSave(null)).toBe(false);
    expect(isOnlineSave("online")).toBe(false);
  });
});

describe("the notes of a tap that opened no room", () => {
  it("say why in the game's words, and nothing when the room is open", () => {
    const words = ONLINE_WORDS.en;
    expect(noteOf("full", words)).toBe(words.full);
    expect(noteOf("busy", words)).toBe(words.busy);
    expect(noteOf("offline", words)).toBe(words.offline);
    // A device that says it is connected is not told "no internet" (Moni 2026-12-16, the room was not deployed yet).
    expect(noteOf("offline", words, true)).toBe(words.unreachable);
    expect(noteOf("full", words, true)).toBe(words.full);
    expect(noteOf("error", words)).toBe(words.failed);
    expect(noteOf("ok", words)).toBeNull();
    expect(noteOf("detached", words)).toBeNull();
  });

  it("exist in every language, none empty", () => {
    const keys = Object.keys(ONLINE_WORDS.en).sort();
    for (const words of Object.values(ONLINE_WORDS)) {
      expect(Object.keys(words).sort()).toEqual(keys);
      const texts: readonly string[] = Object.values(words);
      for (const text of texts) expect(text.trim()).not.toBe("");
    }
    expect(Object.keys(ONLINE_WORDS).sort()).toEqual(["bg", "de", "en"]);
  });
});
