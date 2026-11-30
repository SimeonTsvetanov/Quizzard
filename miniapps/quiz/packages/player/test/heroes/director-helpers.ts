// Helpers of the director tests, ported from the approved prototype's self-test so its seeded samples come out
// the same: every order of a list, the prototype's seeded random numbers (mulberry32) and its shuffle.

/**
 * Returns every order of a list (n! lists).
 * @param items - the list
 */
export function perms<T>(items: readonly T[]): T[][] {
  if (items.length < 2) return [[...items]];
  return items.flatMap((item, index) => perms([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]));
}

/**
 * Returns the prototype's seeded random numbers in [0, 1) (mulberry32).
 * @param seed - any integer
 */
export function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Returns a shuffled copy (Fisher–Yates with the given random numbers).
 * @param items - the list
 * @param random - from rng()
 */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    const item = copy[index];
    const swap = copy[other];
    if (item === undefined || swap === undefined) continue;
    copy[index] = swap;
    copy[other] = item;
  }
  return copy;
}
