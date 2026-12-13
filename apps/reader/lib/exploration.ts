// Slots only move forward. Once skipped, a candidate can never move past a later slot.
export function explore<T extends object>(ordered: T[], candidates: T[], mark: (item: T) => T) {
  const positions = new Map(ordered.map((item, index) => [item, index]));
  let next = 0;
  for (let slot = 9; slot < ordered.length; slot += 10) {
    while (next < candidates.length && positions.get(candidates[next])! <= slot) next++;
    if (next === candidates.length) break;
    const candidate = candidates[next++];
    const index = positions.get(candidate)!;
    positions.set(ordered[slot], index);
    ordered[index] = ordered[slot];
    ordered[slot] = mark(candidate);
    positions.delete(candidate);
  }
  return ordered;
}
