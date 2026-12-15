// Reed–Solomon error correction codewords over GF(256) (ISO/IEC 18004:2015 §7.5.2), for the codeword builder.
// Multiplication is computed bit by bit instead of from log tables: no module-level state, and a version 6
// symbol needs only a few thousand products.

/** The field's reducing polynomial x⁸ + x⁴ + x³ + x² + 1 (ISO/IEC 18004:2015 §7.5.2). */
const FIELD_POLYNOMIAL = 0x11d;

/**
 * Returns the product of two field elements (0–255) in GF(256).
 * @param left - a byte
 * @param right - a byte
 */
export function gfMultiply(left: number, right: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    // Shift the running product one power up, reducing when it leaves the byte.
    product = (product << 1) ^ ((product >>> 7) * FIELD_POLYNOMIAL);
    product ^= ((right >>> bit) & 1) * left;
  }
  return product;
}

/**
 * Returns the generator polynomial ∏ (x − αⁱ), i = 0 … degree − 1, highest power first without its leading 1.
 * @param degree - number of error correction codewords
 */
export function generatorPolynomial(degree: number): readonly number[] {
  let coefficients: number[] = [...new Array<number>(degree - 1).fill(0), 1];
  let root = 1;
  for (let step = 0; step < degree; step++) {
    // Multiply by (x − root): each coefficient times root, plus the next-lower one (unchanged until now).
    coefficients = coefficients.map(
      (value, index) => gfMultiply(value, root) ^ (coefficients[index + 1] ?? 0),
    );
    root = gfMultiply(root, 2);
  }
  return coefficients;
}

/**
 * Returns the error correction codewords of one block: the remainder of data · x^degree divided by the generator.
 * @param data - the block's data codewords
 * @param degree - number of error correction codewords to return
 */
export function reedSolomonRemainder(data: readonly number[], degree: number): readonly number[] {
  const divisor = generatorPolynomial(degree);
  let remainder: readonly number[] = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ (remainder[0] ?? 0);
    const shifted = [...remainder.slice(1), 0];
    remainder = divisor.map(
      (coefficient, index) => (shifted[index] ?? 0) ^ gfMultiply(coefficient, factor),
    );
  }
  return remainder;
}
