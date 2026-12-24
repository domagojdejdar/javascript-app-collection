import { describe, expect, it } from 'vitest';
import { drawMatches, findMatching } from '@/utils/matching';
import { randomInt, shuffle } from '@/utils/random';

const notSelf = (giver: string, receiver: string) => giver !== receiver;

describe('findMatching', () => {
  it('finds the only valid draw every time', () => {
    const next: Record<string, string> = { a: 'b', b: 'c', c: 'd', d: 'a' };
    const onlyCycle = (giver: string, receiver: string) =>
      next[giver] === receiver;

    for (let i = 0; i < 200; i++) {
      const result = findMatching(['a', 'b', 'c', 'd'], onlyCycle)!;
      expect([...result.entries()].sort()).toEqual([
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'd'],
        ['d', 'a'],
      ]);
    }
  });

  it('returns null when no valid draw exists', () => {
    const group = new Set(['a', 'b', 'c']);
    const notInSameGroup = (giver: string, receiver: string) =>
      notSelf(giver, receiver) && !(group.has(giver) && group.has(receiver));

    expect(findMatching(['a', 'b', 'c', 'd', 'e'], notInSameGroup)).toBeNull();
  });

  it('handles two groups of 50, where everyone must draw from the other group', () => {
    const ids = Array.from({ length: 100 }, (_, i) => String(i));
    const otherHalf = (giver: string, receiver: string) =>
      Number(giver) < 50 !== Number(receiver) < 50;

    const result = findMatching(ids, otherHalf)!;

    expect(result.size).toBe(100);
    expect(new Set(result.values()).size).toBe(100);
    for (const [giver, receiver] of result) {
      expect(otherHalf(giver, receiver)).toBe(true);
    }
  });

  it('gives different results across draws', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const results = new Set(
      Array.from({ length: 50 }, () =>
        JSON.stringify([...findMatching(ids, notSelf)!.entries()].sort())
      )
    );
    expect(results.size).toBeGreaterThan(5);
  });
});

describe('random helpers', () => {
  it('returns every whole number below the limit and nothing else', () => {
    const seen = new Set(Array.from({ length: 500 }, () => randomInt(3)));
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });

  it('shuffles a copy and keeps every item', () => {
    const items = [1, 2, 3, 4];
    expect(shuffle(items, () => 0)).toEqual([2, 3, 4, 1]);
    expect(items).toEqual([1, 2, 3, 4]);
  });
});

describe('drawMatches', () => {
  const ids = [...Array(100).keys()].map(String);
  const groups = [
    { participantIds: ids.slice(0, 48) },
    { participantIds: ids.slice(48, 96) },
    { participantIds: ids.slice(96) },
  ];
  const groupOf = (id: string) =>
    groups.findIndex((group) => group.participantIds.includes(id));

  it('draws 100 people in tight groups quickly, every time', () => {
    const times: number[] = [];
    for (let i = 0; i < 200; i++) {
      const start = performance.now();
      const matches = drawMatches(ids, groups)!;
      times.push(performance.now() - start);
      expect(new Set(matches.values()).size).toBe(100);
      for (const [giver, receiver] of matches) {
        expect(groupOf(giver)).not.toBe(groupOf(receiver));
      }
    }
    times.sort((a, b) => a - b);
    console.log(
      `median ${times[100].toFixed(2)} ms, max ${times[199].toFixed(2)} ms`
    );
    expect(times[100]).toBeLessThan(5);
  });

  it('keeps people in overlapping groups apart', () => {
    const overlapping = [
      { participantIds: ['a', 'b'] },
      { participantIds: ['b', 'c'] },
    ];
    for (let i = 0; i < 20; i++) {
      const matches = drawMatches(['a', 'b', 'c', 'd', 'e'], overlapping)!;
      expect(['d', 'e']).toContain(matches.get('b'));
      expect(matches.get('a')).not.toBe('b');
    }
    expect(drawMatches(['a', 'b'], overlapping)).toBeNull();
  });
});
