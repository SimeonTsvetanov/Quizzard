// text → QR matrix: byte mode (UTF-8), versions 1–6, error correction level M (SPEC B2). Pure, no DOM; knows
// nothing of rooms. Picks the smallest version that fits and the mask with the lowest penalty.

import { dataCodewords, interleavedCodewords } from "./codewords.js";
import { createTemplate, drawFormat, placeCodewords, type Grid } from "./layout.js";
import { MASKS, applyMask, type QrMask } from "./mask.js";
import { penaltyScore } from "./penalty.js";
import { utf8Bytes } from "./utf8.js";
import { QR_MAX_BYTES, VERSIONS, type QrVersion } from "./versions.js";

/** A finished QR symbol without its quiet zone. */
export interface QrMatrix {
  readonly version: QrVersion;
  /** The mask pattern the penalty rules chose (also written in the format information). */
  readonly mask: QrMask;
  /** Modules per side, 21–41. */
  readonly size: number;
  /** `modules[y][x]`, true = dark; `size` rows of `size` modules. */
  readonly modules: readonly (readonly boolean[])[];
}

/** Stable codes of `encodeQr` errors. */
export type QrErrorCode = "QR_TEXT_TOO_LONG";

/** Why a text could not become a QR code; `message` says the limit. */
export interface QrError {
  readonly code: QrErrorCode;
  readonly message: string;
}

/** `encodeQr` result: the matrix, or why there is none. */
export type QrResult =
  { readonly ok: true; readonly value: QrMatrix } | { readonly ok: false; readonly error: QrError };

/**
 * Encodes a text as a QR code: byte mode with its UTF-8 bytes, error correction level M, the smallest of
 * versions 1–6 that holds it, and the mask with the lowest penalty (ISO/IEC 18004:2015 §7.8.3; ties → lower mask).
 * @param text - up to 106 UTF-8 bytes; a lone surrogate counts as U+FFFD
 * @returns `ok` with the matrix, or `QR_TEXT_TOO_LONG` for more than 106 bytes
 * @remarks No ECI header is written: phone readers take byte mode as UTF-8 when it is valid UTF-8.
 * @example
 * const result = encodeQr("https://quizmage.com/join#482913"); // version 3, 29×29
 */
export function encodeQr(text: string): QrResult {
  // Every UTF-16 code unit is at least one UTF-8 byte, so a longer string is rejected before it is encoded.
  const bytes = text.length > QR_MAX_BYTES ? [] : utf8Bytes(text);
  const spec = VERSIONS.find((candidate) => candidate.byteCapacity >= bytes.length);
  if (text.length > QR_MAX_BYTES || spec === undefined) {
    return {
      ok: false,
      error: {
        code: "QR_TEXT_TOO_LONG",
        message: `A QR code here holds at most ${String(QR_MAX_BYTES)} bytes of text (UTF-8); shorten the text.`,
      },
    };
  }
  const grid = createTemplate(spec);
  placeCodewords(grid, interleavedCodewords(dataCodewords(bytes, spec), spec));
  // reduce keeps the earlier candidate on a tie, so equal penalties go to the lower mask.
  const best = MASKS.map((mask) => maskedCandidate(grid, mask)).reduce((winner, candidate) =>
    candidate.score < winner.score ? candidate : winner,
  );
  return {
    ok: true,
    value: { version: spec.version, mask: best.mask, size: spec.size, modules: best.modules },
  };
}

/** The grid under one mask with that mask's format information, scored on the complete symbol. */
function maskedCandidate(
  grid: Grid,
  mask: QrMask,
): { readonly mask: QrMask; readonly modules: boolean[][]; readonly score: number } {
  const candidate = applyMask(grid, mask);
  drawFormat(candidate, mask);
  return { mask, modules: candidate.dark, score: penaltyScore(candidate.dark) };
}
