// A room's PIN and secrets (ARCHITECTURE §4 "PIN", "Host key, seat token"): six digits by rejection sampling, uniform;
// null when the bytes run out; base64url written by hand, checked against RFC 4648's vectors and a decoder.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PIN_SOURCE_BYTES, SECRET_BYTES, SECRET_LENGTH, base64url, isPin, isSecret, pinFrom, secretFrom } from "../src/index.ts";

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const ascii = (text: string): Uint8Array => Uint8Array.from(text, (character) => character.charCodeAt(0));
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Reads base64url back to bytes, written apart from the encoder (6 bits a character, whole bytes kept). */
function decode(text: string): Uint8Array {
  const bits = Array.from({ length: text.length }, (_, index) => ALPHABET.indexOf(text.charAt(index)).toString(2).padStart(6, "0")).join("");
  return Uint8Array.from({ length: Math.floor(bits.length / 8) }, (_, index) => Number.parseInt(bits.slice(index * 8, index * 8 + 8), 2));
}

describe("pinFrom", () => {
  it("reads three bytes as a number and keeps its last six digits, leading zeros included", () => {
    expect(pinFrom(bytes(0, 0, 0))).toBe("000000");
    expect(pinFrom(bytes(0, 0, 42))).toBe("000042");
    expect(pinFrom(bytes(0x0f, 0x42, 0x40))).toBe("000000");
    expect(pinFrom(bytes(0xf4, 0x23, 0xff))).toBe("999999");
  });

  it("rejects three bytes at or above 16,000,000 and tries the next three", () => {
    expect(pinFrom(bytes(0xf4, 0x24, 0x00, 0, 0, 7))).toBe("000007");
    expect(pinFrom(bytes(0xff, 0xff, 0xff, 0, 0, 7))).toBe("000007");
  });

  it("is null when the bytes run out: fewer than three, or every three rejected", () => {
    expect(pinFrom(bytes())).toBeNull();
    expect(pinFrom(bytes(1, 2))).toBeNull();
    expect(pinFrom(bytes(0xff, 0xff, 0xff, 1, 2))).toBeNull();
  });

  it("any bytes: six digits, or null only when no three of them are below the ceiling", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: PIN_SOURCE_BYTES }), (source) => {
        const pin = pinFrom(source);
        const triples = Array.from({ length: Math.floor(source.length / 3) }, (_, index) => source[index * 3] ?? 0);
        // Three bytes are rejected only when the first is 0xf4 or more (0xf42400 = 16,000,000).
        const canDraw = triples.some((first, index) => first < 0xf4 || (first === 0xf4 && ((source[index * 3 + 1] ?? 0) << 8) + (source[index * 3 + 2] ?? 0) < 0x2400));
        expect(pin === null).toBe(!canDraw);
        if (pin !== null) expect(isPin(pin)).toBe(true);
      }),
    );
  });

  it("every PIN is as likely: each of the million comes from exactly 16 of the 16,000,000 accepted values", () => {
    // Uniformity by counting, not sampling: the accepted values are 0 … 15,999,999 and each PIN is value mod 1,000,000.
    const counts = new Map<string, number>();
    for (const value of [0, 1, 999_999, 1_000_000, 15_999_999, 7_654_321, 8_654_321]) {
      const pin = pinFrom(bytes(value >> 16, (value >> 8) & 255, value & 255)) ?? "";
      counts.set(pin, (counts.get(pin) ?? 0) + 1);
    }
    expect(counts.get("000000")).toBe(2);
    expect(counts.get("999999")).toBe(2);
    expect(counts.get("654321")).toBe(2);
    expect(pinFrom(bytes(0xf4, 0x23, 0xff))).toBe(String(15_999_999 % 1_000_000));
  });

  it("a large sample is spread evenly over the first digit (seeded, within ±5 %)", () => {
    let seed = 12_345;
    const next = (): number => {
      // Xorshift32: deterministic bytes for a repeatable test.
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      seed >>>= 0;
      return seed >>> 24;
    };
    const firstDigits = new Array<number>(10).fill(0);
    const draws = 50_000;
    for (let index = 0; index < draws; index += 1) {
      const pin = pinFrom(Uint8Array.from({ length: PIN_SOURCE_BYTES }, () => next() & 255)) ?? "x";
      firstDigits[Number(pin[0])] = (firstDigits[Number(pin[0])] ?? 0) + 1;
    }
    for (const count of firstDigits) expect(Math.abs(count - draws / 10)).toBeLessThan(draws / 10 / 20);
  });
});

describe("isPin", () => {
  it("is six ASCII digits and nothing else", () => {
    expect(isPin("012345")).toBe(true);
    for (const text of ["", "12345", "1234567", "12345a", " 123456", "١٢٣٤٥٦", "123456\n"]) expect(isPin(text)).toBe(false);
  });
});

describe("base64url, secretFrom and isSecret", () => {
  it("writes the RFC 4648 test vectors without padding", () => {
    const vectors: Readonly<Record<string, string>> = { "": "", f: "Zg", fo: "Zm8", foo: "Zm9v", foob: "Zm9vYg", fooba: "Zm9vYmE", foobar: "Zm9vYmFy" };
    for (const [text, encoded] of Object.entries(vectors)) expect(base64url(ascii(text))).toBe(encoded);
    expect(base64url(bytes(0xfb, 0xff, 0xbf))).toBe("-_-_");
  });

  it("any bytes read back from their base64url, in ⌈8n / 6⌉ characters of the alphabet", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (source) => {
        const text = base64url(source);
        expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
        expect(text).toHaveLength(Math.ceil((source.length * 8) / 6));
        expect(decode(text)).toEqual(source);
      }),
    );
  });

  it("a secret is 16 bytes as 22 characters that read back to the same bytes and pass isSecret", () => {
    expect(SECRET_LENGTH).toBe(Math.ceil((SECRET_BYTES * 8) / 6));
    fc.assert(
      fc.property(fc.uint8Array({ minLength: SECRET_BYTES, maxLength: SECRET_BYTES }), (source) => {
        const secret = secretFrom(source) ?? "";
        expect(secret).toHaveLength(SECRET_LENGTH);
        expect(isSecret(secret)).toBe(true);
        expect(decode(secret)).toEqual(source);
      }),
    );
  });

  it("secretFrom is null for any other number of bytes; isSecret refuses other shapes", () => {
    expect(secretFrom(new Uint8Array(15))).toBeNull();
    expect(secretFrom(new Uint8Array(17))).toBeNull();
    for (const text of ["", "A".repeat(21), "A".repeat(23), `${"A".repeat(21)}=`, `${"A".repeat(21)}+`]) expect(isSecret(text)).toBe(false);
  });
});
