// The pairing code and the device key (docs/agents/SPEC.md §4b): 8 characters without look-alikes, every code as
// likely as any other; typed codes read with any case and separators; keys as the rooms' secrets (base64url).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, CODE_LENGTH, CODE_SOURCE_BYTES, CODE_TTL_MS, DEVICE_HASH_LENGTH, DEVICE_KEY_BYTES, DEVICE_KEY_LENGTH, base64url, codeFrom, deviceKeyFrom, isCode, isDeviceHash, isDeviceKey, readCode, showCode } from "../src/index.ts";

const ascii = (text: string): Uint8Array => Uint8Array.from(text, (character) => character.charCodeAt(0));

describe("the alphabet", () => {
  it("has 32 different characters and none that looks like another", () => {
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(new Set(CODE_ALPHABET).size).toBe(32);
    for (const lookAlike of "IO01") expect(CODE_ALPHABET).not.toContain(lookAlike);
    expect(CODE_ALPHABET).toMatch(/^[A-Z2-9]+$/);
  });

  it("a code is good for ten minutes", () => {
    expect(CODE_TTL_MS).toBe(10 * 60 * 1000);
  });
});

describe("codeFrom", () => {
  it("picks a character with the low five bits of each byte", () => {
    expect(codeFrom(Uint8Array.from([0, 1, 2, 31, 32, 33, 255, 224]))).toBe("ABC9AB9A");
  });

  it("is null unless exactly eight bytes are given", () => {
    expect(codeFrom(new Uint8Array(CODE_SOURCE_BYTES - 1))).toBeNull();
    expect(codeFrom(new Uint8Array(CODE_SOURCE_BYTES + 1))).toBeNull();
    expect(codeFrom(new Uint8Array(0))).toBeNull();
  });

  it("every character is as likely: each comes from exactly 8 of the 256 bytes, at every place", () => {
    const counts = new Map<string, number>();
    for (let byte = 0; byte < 256; byte += 1) {
      const character = codeFrom(new Uint8Array(CODE_SOURCE_BYTES).fill(byte))?.charAt(0) ?? "";
      counts.set(character, (counts.get(character) ?? 0) + 1);
    }
    expect(counts.size).toBe(32);
    expect([...counts.values()].every((count) => count === 8)).toBe(true);
  });

  it("any eight bytes make a code; a place depends on its own byte only", () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: CODE_SOURCE_BYTES, maxLength: CODE_SOURCE_BYTES }), fc.nat(CODE_LENGTH - 1), fc.nat(255), (bytes, place, other) => {
        const code = codeFrom(bytes) ?? "";
        expect(isCode(code)).toBe(true);
        const changed = Uint8Array.from(bytes);
        changed[place] = other;
        const next = codeFrom(changed) ?? "";
        for (let index = 0; index < CODE_LENGTH; index += 1) if (index !== place) expect(next.charAt(index)).toBe(code.charAt(index));
      }),
    );
  });
});

describe("readCode and showCode", () => {
  it("shows two groups of four and reads them back", () => {
    expect(showCode("ABCDEFGH")).toBe("ABCD-EFGH");
    expect(readCode("ABCD-EFGH")).toBe("ABCDEFGH");
  });

  it.each(["abcdefgh", "abcd-efgh", " ABCD EFGH ", "a b c d e f g h", "ABCD\tEFGH", "ab-cd-ef-gh"])("reads %j as ABCDEFGH", (typed) => {
    expect(readCode(typed)).toBe("ABCDEFGH");
  });

  it.each(["", "ABCDEFG", "ABCDEFGHJ", "ABCDEFG0", "ABCDEFG1", "ABCDEFGI", "ABCDEFGO", "ABCD_EFGH", "ABCDEFGЖ", "A".repeat(40)])("refuses %j", (typed) => {
    expect(readCode(typed)).toBeNull();
  });

  it("any code survives being shown and typed back in lower case", () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: CODE_SOURCE_BYTES, maxLength: CODE_SOURCE_BYTES }), (bytes) => {
        const code = codeFrom(bytes) ?? "";
        expect(readCode(showCode(code))).toBe(code);
        expect(readCode(` ${showCode(code).toLowerCase()} `)).toBe(code);
      }),
    );
  });

  it("isCode takes only the kept form", () => {
    expect(isCode("ABCDEFGH")).toBe(true);
    expect(isCode("ABCD-EFGH")).toBe(false);
    expect(isCode("abcdefgh")).toBe(false);
  });
});

describe("base64url and the device key", () => {
  it("matches RFC 4648's test vectors, without padding", () => {
    expect(base64url(ascii(""))).toBe("");
    expect(base64url(ascii("f"))).toBe("Zg");
    expect(base64url(ascii("fo"))).toBe("Zm8");
    expect(base64url(ascii("foo"))).toBe("Zm9v");
    expect(base64url(ascii("foobar"))).toBe("Zm9vYmFy");
    expect(base64url(Uint8Array.from([0xfb, 0xff]))).toBe("-_8");
  });

  it("a key is 22 characters from 16 bytes, and null from any other count", () => {
    const key = deviceKeyFrom(new Uint8Array(DEVICE_KEY_BYTES).fill(255));
    expect(key).toBe("_____________________w");
    expect(key).toHaveLength(DEVICE_KEY_LENGTH);
    expect(deviceKeyFrom(new Uint8Array(DEVICE_KEY_BYTES - 1))).toBeNull();
    expect(deviceKeyFrom(new Uint8Array(DEVICE_KEY_BYTES + 1))).toBeNull();
  });

  it("any 16 bytes make a key of the right shape; any 32 a hash of the right shape", () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: DEVICE_KEY_BYTES, maxLength: DEVICE_KEY_BYTES }), fc.uint8Array({ minLength: 32, maxLength: 32 }), (bytes, digest) => {
        expect(isDeviceKey(deviceKeyFrom(bytes) ?? "")).toBe(true);
        expect(base64url(digest)).toHaveLength(DEVICE_HASH_LENGTH);
        expect(isDeviceHash(base64url(digest))).toBe(true);
      }),
    );
  });

  it("shapes are exact", () => {
    expect(isDeviceKey("A".repeat(21))).toBe(false);
    expect(isDeviceKey("A".repeat(23))).toBe(false);
    expect(isDeviceKey(`${"A".repeat(21)}=`)).toBe(false);
    expect(isDeviceHash("A".repeat(42))).toBe(false);
    expect(isDeviceHash("A".repeat(22))).toBe(false);
  });
});
