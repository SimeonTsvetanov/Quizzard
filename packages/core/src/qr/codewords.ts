// The codeword sequence of a byte-mode symbol (ISO/IEC 18004:2015 §7.4 data, §7.5 error correction, §7.6 order).
// Used by the encoder before the codewords are placed in the matrix.

import { reedSolomonRemainder } from "./reed-solomon.js";
import type { VersionSpec } from "./versions.js";

/** Byte mode indicator 0100 (ISO/IEC 18004:2015 Table 2). */
const BYTE_MODE = 0b0100;
/** Bits of the character count in byte mode for versions 1–9 (Table 3). */
const COUNT_BITS = 8;
/** The two pad codewords, alternating (§7.4.10). */
const PAD_CODEWORDS = [0xec, 0x11] as const;

/**
 * Returns the data codewords: mode, count, bytes, terminator, zero bits to a byte boundary, then pad codewords.
 * @param bytes - the text's bytes; at most `spec.byteCapacity`
 * @param spec - the version the codewords are for
 */
export function dataCodewords(bytes: readonly number[], spec: VersionSpec): readonly number[] {
  const capacity = spec.dataPerBlock * spec.blocks;
  const bits: number[] = [];
  appendBits(bits, BYTE_MODE, 4);
  appendBits(bits, bytes.length, COUNT_BITS);
  for (const byte of bytes) appendBits(bits, byte, 8);
  // Terminator: up to four zero bits, fewer when the symbol is full (§7.4.9).
  appendBits(bits, 0, Math.min(4, capacity * 8 - bits.length));
  appendBits(bits, 0, (8 - (bits.length % 8)) % 8);
  const codewords: number[] = [];
  for (let start = 0; start < bits.length; start += 8) {
    codewords.push(bits.slice(start, start + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  }
  for (let pad = 0; codewords.length < capacity; pad++) codewords.push(PAD_CODEWORDS[pad % 2] ?? 0);
  return codewords;
}

/**
 * Returns the final codeword sequence: data codewords split into blocks, each block's error correction
 * codewords appended, both interleaved block by block (§7.6).
 * @param data - all data codewords of the symbol
 * @param spec - the version's block layout
 */
export function interleavedCodewords(
  data: readonly number[],
  spec: VersionSpec,
): readonly number[] {
  const blocks: (readonly number[])[] = [];
  for (let block = 0; block < spec.blocks; block++) {
    blocks.push(data.slice(block * spec.dataPerBlock, (block + 1) * spec.dataPerBlock));
  }
  const corrections = blocks.map((block) => reedSolomonRemainder(block, spec.eccPerBlock));
  return [...interleave(blocks, spec.dataPerBlock), ...interleave(corrections, spec.eccPerBlock)];
}

function interleave(blocks: readonly (readonly number[])[], length: number): number[] {
  const sequence: number[] = [];
  for (let index = 0; index < length; index++) {
    for (const block of blocks) sequence.push(block[index] ?? 0);
  }
  return sequence;
}

function appendBits(bits: number[], value: number, count: number): void {
  for (let bit = count - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1);
}
