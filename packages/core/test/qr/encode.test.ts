import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { QR_MAX_BYTES, encodeQr, type QrMatrix } from "../../src/qr/index.js";
import { dataCodewords, interleavedCodewords } from "../../src/qr/codewords.js";
import { formatBits } from "../../src/qr/layout.js";
import {
  gfMultiply,
  generatorPolynomial,
  reedSolomonRemainder,
} from "../../src/qr/reed-solomon.js";
import { utf8Bytes } from "../../src/qr/utf8.js";
import { VERSIONS, type VersionSpec } from "../../src/qr/versions.js";

/** Unwraps an `ok` result; fails the test otherwise. */
function matrixOf(text: string): QrMatrix {
  const result = encodeQr(text);
  if (!result.ok) {
    throw new Error(`expected a matrix for ${JSON.stringify(text)}: ${result.error.code}`);
  }
  return result.value;
}

/** The level-M layout of a version; fails the test for a version this module does not draw. */
function spec(version: number): VersionSpec {
  const found = VERSIONS.find((candidate) => candidate.version === version);
  if (found === undefined) throw new Error(`no version ${String(version)}`);
  return found;
}

/** αᵏ as an integer: 2 multiplied k times in GF(256). */
function alpha(exponent: number): number {
  let value = 1;
  for (let step = 0; step < exponent; step++) value = gfMultiply(value, 2);
  return value;
}

describe("published vectors", () => {
  // Byte-mode capacity at level M, versions 1–6: ISO/IEC 18004:2015 Table 7;
  // thonky.com/qr-code-tutorial/character-capacities (read 2026-12-15).
  it.each([
    [1, 14],
    [2, 26],
    [3, 42],
    [4, 62],
    [5, 84],
    [6, 106],
  ])("version %i-M holds %i bytes, one more needs the next version", (version, bytes) => {
    expect(spec(version).byteCapacity).toBe(bytes);
    expect(matrixOf("a".repeat(bytes)).version).toBe(version);
    if (version < 6) expect(matrixOf("a".repeat(bytes + 1)).version).toBe(version + 1);
  });

  // The 1-M "HELLO WORLD" block: data codewords → error correction codewords;
  // thonky.com/qr-code-tutorial/error-correction-coding, step 8–10 (read 2026-12-15).
  it("computes the ten error correction codewords of thonky's 1-M block", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomonRemainder(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  // Generator polynomial for 10 codewords in alpha notation, same page, "The Generator Polynomial".
  it("builds thonky's generator polynomial for 10 codewords", () => {
    expect(generatorPolynomial(10)).toEqual([251, 67, 46, 61, 118, 70, 64, 94, 32, 45].map(alpha));
  });

  // Format information strings for level M, masks 0–7: thonky.com/qr-code-tutorial/format-version-tables
  // (read 2026-12-15); ISO/IEC 18004:2015 Annex C, Table C.1.
  it.each([
    [0, "101010000010010"],
    [1, "101000100100101"],
    [2, "101111001111100"],
    [3, "101101101001011"],
    [4, "100010111111001"],
    [5, "100000011001110"],
    [6, "100111110010111"],
    [7, "100101010100000"],
  ])("level M with mask %i has format bits %s", (mask, bits) => {
    expect(formatBits(mask).toString(2).padStart(15, "0")).toBe(bits);
  });

  // "Hello, world!" in byte mode (thonky.com/qr-code-tutorial/byte-mode-encoding) finished as a 1-M symbol by
  // the rules of thonky's data-encoding page: 0100, count 00001101, the 13 bytes, terminator 0000, pad 0xEC.
  it("encodes thonky's byte-mode example as 1-M data codewords", () => {
    const bytes = utf8Bytes("Hello, world!");
    expect(bytes).toEqual([
      0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x2c, 0x20, 0x77, 0x6f, 0x72, 0x6c, 0x64, 0x21,
    ]);
    expect(dataCodewords(bytes, spec(1))).toEqual([
      0x40, 0xd4, 0x86, 0x56, 0xc6, 0xc6, 0xf2, 0xc2, 0x07, 0x76, 0xf7, 0x26, 0xc6, 0x42, 0x10,
      0xec,
    ]);
  });
});

describe("codewords", () => {
  it("pads with alternating 0xEC 0x11 and fills every data codeword of the version", () => {
    for (const version of VERSIONS) {
      const codewords = dataCodewords([], version);
      expect(codewords).toHaveLength(version.dataPerBlock * version.blocks);
      expect(codewords.slice(0, 4)).toEqual([0x40, 0x00, 0xec, 0x11]);
    }
  });

  it("leaves no room for a terminator when the text fills the version exactly", () => {
    const versionOne = spec(1);
    const codewords = dataCodewords(
      new Array<number>(versionOne.byteCapacity).fill(0xff),
      versionOne,
    );
    expect(codewords).toHaveLength(16);
    expect(codewords.at(-1)).toBe(0xf0);
  });

  it("interleaves the blocks of version 6 (4 × 27 data + 4 × 16 error correction codewords)", () => {
    const data = Array.from({ length: 108 }, (_, index) => index);
    const sequence = interleavedCodewords(data, spec(6));
    expect(sequence).toHaveLength(172);
    expect(sequence.slice(0, 8)).toEqual([0, 27, 54, 81, 1, 28, 55, 82]);
    expect(sequence.slice(104, 108)).toEqual([26, 53, 80, 107]);
    expect(sequence.slice(108, 112)).toEqual(
      [0, 27, 54, 81].map((start) => reedSolomonRemainder(data.slice(start, start + 27), 16)[0]),
    );
  });
});

describe("encodeQr", () => {
  it("draws the real lobby address as version 3, 29 × 29", () => {
    const matrix = matrixOf("https://quizmage.com/join#482913");
    expect(matrix).toMatchObject({ version: 3, size: 29 });
    expect(matrix.modules).toHaveLength(29);
    expect(matrix.modules.every((row) => row.length === 29)).toBe(true);
  });

  it("draws the three finders, the timing patterns and the dark module", () => {
    const { modules, size } = matrixOf("finder");
    const finderRow = [true, true, true, true, true, true, true, false];
    expect(modules[0]?.slice(0, 8)).toEqual(finderRow);
    expect(modules[0]?.slice(size - 8)).toEqual([...finderRow].reverse());
    expect(modules[size - 1]?.slice(0, 8)).toEqual(finderRow);
    expect(modules[6]?.slice(8, size - 8)).toEqual(
      Array.from({ length: size - 16 }, (_, index) => index % 2 === 0),
    );
    expect(modules[size - 8]?.[8]).toBe(true);
  });

  it("writes the chosen mask's format bits in both copies", () => {
    const { modules, size, mask } = matrixOf("format bits");
    const bits = formatBits(mask);
    const bitAt = (index: number): boolean => ((bits >>> index) & 1) === 1;
    // Second copy: bits 0–7 along row 8 from the right edge, bits 8–14 down column 8 from row size − 7.
    for (let index = 0; index < 8; index++) {
      expect(modules[8]?.[size - 1 - index]).toBe(bitAt(index));
    }
    for (let index = 8; index < 15; index++) {
      expect(modules[size - 15 + index]?.[8]).toBe(bitAt(index));
    }
    expect(modules[0]?.[8]).toBe(bitAt(0));
    expect(modules[8]?.[0]).toBe(bitAt(14));
  });

  it("encodes the empty text as version 1", () => {
    expect(matrixOf("").version).toBe(1);
  });

  it.each([
    ["107 ASCII bytes", "a".repeat(QR_MAX_BYTES + 1)],
    ["54 Cyrillic letters (108 bytes)", "я".repeat(54)],
    ["a very long string", "x".repeat(1_000_000)],
  ])("refuses %s with QR_TEXT_TOO_LONG", (_name, text) => {
    const result = encodeQr(text);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("QR_TEXT_TOO_LONG");
      expect(result.error.message).toContain("106 bytes");
    }
  });

  it("takes 53 Cyrillic letters (106 bytes) as version 6", () => {
    expect(matrixOf("я".repeat(53)).version).toBe(6);
  });

  // Property: never throws; ok exactly when the UTF-8 text fits 106 bytes. On failure fast-check prints
  // { seed, path }: replay with fc.assert(property, { seed, path, endOnFailure: true }).
  it("never throws and answers ok exactly when the text fits", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 140 }), (text) => {
        const result = encodeQr(text);
        expect(result.ok).toBe(new TextEncoder().encode(text).length <= QR_MAX_BYTES);
      }),
    );
  });
});

describe("utf8Bytes", () => {
  it("writes a lone surrogate as U+FFFD and an emoji as four bytes", () => {
    expect(utf8Bytes("\ud800")).toEqual([0xef, 0xbf, 0xbd]);
    expect(utf8Bytes("😀")).toEqual([0xf0, 0x9f, 0x98, 0x80]);
  });

  // Property: equal to TextEncoder for any string, lone surrogates included. Replay with { seed, path }.
  it("gives the same bytes as TextEncoder", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        expect(utf8Bytes(text)).toEqual([...new TextEncoder().encode(text)]);
      }),
    );
  });
});
