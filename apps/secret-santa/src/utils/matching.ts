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
    const wanted = options.get(giver)!;
    // Moving someone else is slow, so take a free receiver if there is one
    const free = wanted.find((receiver) => !giverOf.has(receiver));
    if (free !== undefined) {
      giverOf.set(free, giver);
      return true;
    }
    for (const receiver of wanted) {
      if (visited.has(receiver)) continue;
      visited.add(receiver);

      if (place(giverOf.get(receiver)!, visited)) {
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

/**
 * Draws a receiver for everyone, never themselves or someone they share a
 * group with
 *
 * @returns receiver by giver, or null when no valid draw exists
 */
export function drawMatches(
  ids: readonly string[],
  groups: readonly { participantIds: readonly string[] }[],
  pick: RandomInt = randomInt
): Map<string, string> | null {
  const blocked = new Map(ids.map((id) => [id, new Set([id])]));
  for (const { participantIds } of groups) {
    for (const id of participantIds) {
      for (const other of participantIds) blocked.get(id)?.add(other);
    }
  }
  return findMatching(
    ids,
    (giver, receiver) => !blocked.get(giver)!.has(receiver),
    pick
  );
}
