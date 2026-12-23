/**
 * Unbiased random helpers. No DOM use, so the server can share them.
 */

export type RandomInt = (maxExclusive: number) => number;

// Asking for many numbers at once is far faster than one at a time
const pool = new Uint32Array(1024);
let used = pool.length;

function nextRandom(): number {
  if (used === pool.length) {
    crypto.getRandomValues(pool);
    used = 0;
  }
  return pool[used++];
}

/**
 * Random whole number from 0 up to, but not including, maxExclusive
 */
export const randomInt: RandomInt = (maxExclusive) => {
  const range = 2 ** 32;
  // Values past the last full multiple would make small numbers more likely
  const limit = range - (range % maxExclusive);
  let value;

  do {
    value = nextRandom();
  } while (value >= limit);

  return value % maxExclusive;
};

/**
 * Returns a shuffled copy (Fisher-Yates)
 */
export function shuffle<T>(
  items: readonly T[],
  pick: RandomInt = randomInt
): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
