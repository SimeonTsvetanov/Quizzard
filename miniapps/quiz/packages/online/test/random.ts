// Shared by the seeded random tests: the same seed draws the same evening.

/**
 * Returns a small seeded source of random numbers in [0, 1) (mulberry32).
 * @param seed - a whole number
 */
export function rngOf(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
