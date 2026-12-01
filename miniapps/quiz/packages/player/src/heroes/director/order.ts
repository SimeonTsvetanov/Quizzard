// The order of a scene (heroes PLAN §1.2, H-14): teams level on points keep their order of the scene before among
// themselves, and the seed that picks a scene's mix of push and magic. Pure.

/**
 * Returns the standings' order with the teams that share a rank in their order of `prev` (a shared place has no
 * order of its own: nobody pushes a level team aside for it, H-14).
 * @param prev - the order before (team ids, best first)
 * @param next - the same teams in the standings' order
 * @param ranks - the rank of each place of `next` (from ranksOf)
 */
export function levelInOrder(prev: readonly string[], next: readonly string[], ranks: readonly number[]): string[] {
  const before = new Map(prev.map((id, index) => [id, index]));
  const placed = next.map((id, index) => ({ id, rank: ranks[index] ?? index + 1 }));
  placed.sort((a, b) => a.rank - b.rank || (before.get(a.id) ?? 0) - (before.get(b.id) ?? 0));
  return placed.map((one) => one.id);
}

/**
 * Returns the seed of a round's scene: FNV-1a (32 bit) of `roundId|prev|next`, so every window that shows the
 * same change plays the same scene, and another round or another change gets another mix of push and magic.
 * @param roundId - the round the standings are after
 * @param prev - the order before (team ids, best first)
 * @param next - the order after
 * @returns an unsigned 32-bit integer
 */
export function sceneSeed(roundId: string, prev: readonly string[], next: readonly string[]): number {
  const text = `${roundId}|${prev.join()}|${next.join()}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
