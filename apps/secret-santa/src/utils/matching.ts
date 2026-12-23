/**
 * Pairs every giver with a different receiver.
 * No DOM use, so the server can share it.
 */

import { randomInt, shuffle, type RandomInt } from './random';

/**
 * Finds a random valid pairing using augmenting paths: when a receiver is
 * already taken, their giver is moved to someone else if possible.
 *
 * @returns receiver by giver, or null when no valid pairing exists
 */
export function findMatching(
  ids: readonly string[],
  isAllowed: (giverId: string, receiverId: string) => boolean,
  pick: RandomInt = randomInt
): Map<string, string> | null {
  const options = new Map(
    ids.map((giver) => [
      giver,
      shuffle(
        ids.filter((receiver) => isAllowed(giver, receiver)),
        pick
      ),
    ])
  );
  const giverOf = new Map<string, string>();

  const place = (giver: string, visited: Set<string>): boolean => {
    for (const receiver of options.get(giver)!) {
      if (visited.has(receiver)) continue;
      visited.add(receiver);

      const current = giverOf.get(receiver);
      if (current === undefined || place(current, visited)) {
        giverOf.set(receiver, giver);
        return true;
      }
    }
    return false;
  };

  for (const giver of shuffle(ids, pick)) {
    if (!place(giver, new Set())) return null;
  }

  return new Map([...giverOf].map(([receiver, giver]) => [giver, receiver]));
}
