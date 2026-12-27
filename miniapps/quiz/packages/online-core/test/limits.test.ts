// The online limits (ARCHITECTURE §4): the protocol's own numbers, each number repeated from the quiz core or the player
// pinned to its original (the package may import only the core's play entry), and the UTF-8 counting of frame sizes.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as coreLimits from "../../core/src/limits.ts";
import { QUIZ_LANGUAGES } from "../../core/src/languages.ts";
import { TEAM_NAME_MAX } from "../../player/src/game/state.ts";
import { PLAYER_LANGUAGES } from "../../player/src/hero-types.ts";
import { HERO_IDS } from "../../player/src/mascots.ts";
import * as online from "../src/index.ts";

describe("the protocol's numbers (ARCHITECTURE §4)", () => {
  it("has the frame sizes, rates and versions of the plan", () => {
    expect(online.PHONE_FRAME_MAX_BYTES).toBe(4_096);
    expect(online.HOST_FRAME_MAX_BYTES).toBe(16_384);
    expect([online.PHONE_FRAMES_PER_WINDOW, online.FRAME_WINDOW_MS]).toEqual([20, 10_000]);
    expect(online.BAD_FRAMES_TO_CLOSE).toBe(5);
    // Ten hours since the owner's decision of 2026-12-15 (was five); thirty minutes after the end (SPEC O7).
    expect(online.ROOM_LIFETIME_MS).toBe(10 * 60 * 60 * 1000);
    expect(online.ROOM_AFTER_END_MS).toBe(30 * 60 * 1000);
    expect([online.PROTOCOL, online.ONLINE_MARK]).toEqual([1, "quizzard-online"]);
    expect(online.SPOKEN_VERSIONS).toEqual([online.PROTOCOL, online.PROTOCOL - 1]);
  });

  it("a host key or seat token is 16 random bytes in base64url without padding", () => {
    expect(online.SECRET_LENGTH).toBe(Math.ceil((16 * 8) / 6));
  });
});

describe("numbers repeated from the quiz core and the player stay equal to their originals", () => {
  it("names, answers, lists and seats", () => {
    expect(online.NAME_MAX).toBe(TEAM_NAME_MAX);
    expect(online.ANSWER_TEXT_MAX).toBe(coreLimits.ANSWER_TEXT_MAX);
    expect(online.LIST_ITEMS_MAX).toBe(coreLimits.LIST_ITEMS_MAX);
    expect(online.MAX_SEATS).toBe(coreLimits.MAX_TEAMS);
    expect(online.HERO_COUNT).toBe(HERO_IDS.length);
    expect(online.ROUND_QUESTIONS_MAX).toBe(coreLimits.MAX_QUESTIONS_PER_ROUND);
  });

  it("a question's text, options and unit", () => {
    expect(online.QUESTION_TEXT_MAX).toBe(coreLimits.PROMPT_MAX);
    expect(online.OPTIONS_MAX).toBe(coreLimits.MAX_OPTIONS);
    expect(online.OPTION_TEXT_MAX).toBe(coreLimits.OPTION_TEXT_MAX);
    expect(online.UNIT_MAX).toBe(coreLimits.NUMBER_UNIT_MAX);
    expect(online.QUESTION_NUMBER_MAX).toBeGreaterThanOrEqual(coreLimits.MAX_ROUNDS * coreLimits.MAX_QUESTIONS_PER_ROUND);
  });

  it("the languages are the quiz core's and the player's, in their order", () => {
    expect(online.ONLINE_LANGUAGES).toEqual(QUIZ_LANGUAGES);
    expect(online.ONLINE_LANGUAGES).toEqual(PLAYER_LANGUAGES);
  });
});

describe("fitsCharacters", () => {
  it("counts characters as the core's cut does", () => {
    expect(online.fitsCharacters("abc", 3)).toBe(true);
    expect(online.fitsCharacters("abcd", 3)).toBe(false);
    expect(online.fitsCharacters("👨‍👩‍👧".repeat(3), 3)).toBe(true);
    expect(online.fitsCharacters("", 0)).toBe(true);
  });

  it("fitsText also caps the UTF-16 units at UNITS_PER_CHARACTER per character; cutText cuts to that rule", () => {
    expect(online.UNITS_PER_CHARACTER).toBe(8);
    expect(online.fitsText("👨‍👩‍👧".repeat(3), 3)).toBe(true);
    expect(online.fitsText(`a${"\u0301".repeat(8)}`, 1)).toBe(false);
    expect(online.cutText(`ab${"\u0301".repeat(30)}c`, 3)).toBe("a");
    expect(online.cutText("abcd", 3)).toBe("abc");
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 30 }), fc.integer({ min: 0, max: 10 }), (text, max) => {
        expect(online.fitsText(online.cutText(text, max), max)).toBe(true);
      }),
    );
  });
});

describe("utf8Length and fitsBytes", () => {
  it("count 1 to 4 bytes per character, and 3 for a lone surrogate (as U+FFFD)", () => {
    expect(online.utf8Length("")).toBe(0);
    expect(online.utf8Length("a")).toBe(1);
    expect(online.utf8Length("ж")).toBe(2);
    expect(online.utf8Length("€")).toBe(3);
    expect(online.utf8Length("😀")).toBe(4);
    expect(online.utf8Length("\uD800")).toBe(3);
    expect(online.utf8Length("a\uDC00b")).toBe(5);
    expect(online.utf8Length("\uD83D😀")).toBe(7);
  });

  it("utf8Length is what encodeURIComponent counts, for any well-formed text", () => {
    // Property: each %XX of encodeURIComponent is one byte; any other character is one ASCII byte.
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 40 }), (text) => {
        expect(online.utf8Length(text)).toBe(encodeURIComponent(text).replace(/%[0-9A-F]{2}/g, "x").length);
      }),
    );
  });

  it("fitsBytes decides as utf8Length does, for any text and any limit", () => {
    // Property: the shortcuts by length never change the answer.
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 80 }), fc.nat({ max: 400 }), (text, maxBytes) => {
        expect(online.fitsBytes(text, maxBytes)).toBe(online.utf8Length(text) <= maxBytes);
      }),
    );
  });
});
