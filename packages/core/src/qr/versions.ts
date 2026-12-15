// The QR versions this module draws: 1–6 at error correction level M, byte mode (SPEC B2). Shared by the
// codeword builder (block layout) and the matrix builder (size, alignment pattern).

/** A QR version this module can draw: 21×21 (1) to 41×41 (6) modules. */
export type QrVersion = 1 | 2 | 3 | 4 | 5 | 6;

/** Block layout of one version at level M. */
export interface VersionSpec {
  readonly version: QrVersion;
  /** Modules per side: 17 + 4 × version. */
  readonly size: number;
  /** Data codewords per block (all blocks are equal up to version 6 at level M). */
  readonly dataPerBlock: number;
  /** Error correction codewords per block. */
  readonly eccPerBlock: number;
  readonly blocks: number;
  /** Longest text in bytes: data codewords − 12 bits of header (mode 4 + length 8), rounded down. */
  readonly byteCapacity: number;
}

// ISO/IEC 18004:2015 Table 9, level M rows for versions 1–6 (also thonky.com/qr-code-tutorial/error-correction-table):
// [version, data codewords per block, error correction codewords per block, blocks].
const LEVEL_M: readonly (readonly [QrVersion, number, number, number])[] = [
  [1, 16, 10, 1],
  [2, 28, 16, 1],
  [3, 44, 26, 1],
  [4, 32, 18, 2],
  [5, 43, 24, 2],
  [6, 27, 16, 4],
];

/** The six versions at level M, smallest first. */
export const VERSIONS: readonly VersionSpec[] = LEVEL_M.map(
  ([version, dataPerBlock, eccPerBlock, blocks]) => ({
    version,
    size: 17 + 4 * version,
    dataPerBlock,
    eccPerBlock,
    blocks,
    byteCapacity: dataPerBlock * blocks - 2,
  }),
);

/** Longest text in UTF-8 bytes that fits version 6 at level M. */
export const QR_MAX_BYTES = 106;
