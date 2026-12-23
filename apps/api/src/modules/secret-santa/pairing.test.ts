import { describe, expect, it } from "vitest";
import { makePairs, maximumMatching, shuffle } from "./pairing.js";

/** A small deterministic generator, so a failure can be replayed. */
function seeded(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return Math.floor((state / 4294967296) * limit);
  };
}

describe("pairing", () => {
  it("pairs two people", () => {
    const { pairs, unpaired } = makePairs(["a", "b"]);
    expect(pairs).toHaveLength(1);
    expect([...pairs[0]!].sort()).toEqual(["a", "b"]);
    expect(unpaired).toEqual([]);
  });

  it.each([2, 4, 10, 40, 101])(
    "with %i people: each is in at most one pair, none with themselves",
    (count) => {
      const ids = Array.from({ length: count }, (_, i) => `p${i}`);
      const { pairs, unpaired } = makePairs(ids, () => true, seeded(count));
      const seen = pairs.flat();
      expect(new Set(seen).size).toBe(seen.length);
      for (const [a, b] of pairs) expect(a).not.toBe(b);
      expect(pairs.length).toBe(Math.floor(count / 2));
      expect(unpaired).toHaveLength(count % 2);
      expect(new Set([...seen, ...unpaired])).toEqual(new Set(ids));
    },
  );

  it("leaves exactly one person out for an odd count, and one person alone pairs with no one", () => {
    expect(makePairs(["a", "b", "c"]).unpaired).toHaveLength(1);
    expect(makePairs(["a"])).toEqual({ pairs: [], unpaired: ["a"] });
    expect(makePairs([])).toEqual({ pairs: [], unpaired: [] });
  });

  it("ignores a repeated id", () => {
    const { pairs, unpaired } = makePairs(["a", "a", "b"]);
    expect(pairs).toHaveLength(1);
    expect(unpaired).toEqual([]);
  });

  it("is fair: over many runs everyone is left out about equally, and every partner is possible", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const out = new Map(ids.map((id) => [id, 0]));
    const partnersOfA = new Map<string, number>();
    const random = seeded(7);
    const runs = 5000;
    for (let i = 0; i < runs; i++) {
      const { pairs, unpaired } = makePairs(ids, () => true, random);
      out.set(unpaired[0]!, out.get(unpaired[0]!)! + 1);
      for (const [x, y] of pairs) {
        if (x === "a") partnersOfA.set(y, (partnersOfA.get(y) ?? 0) + 1);
        if (y === "a") partnersOfA.set(x, (partnersOfA.get(x) ?? 0) + 1);
      }
    }
    for (const count of out.values())
      expect(Math.abs(count / runs - 0.2)).toBeLessThan(0.03);
    expect([...partnersOfA.keys()].sort()).toEqual(["b", "c", "d", "e"]);
  });

  it("keeps people apart when told to, leaving them unpaired rather than forcing a pair", () => {
    const apart = (a: string, b: string) => !(a + b === "ab" || a + b === "ba");
    const { pairs, unpaired } = makePairs(["a", "b"], apart);
    expect(pairs).toEqual([]);
    expect(unpaired.sort()).toEqual(["a", "b"]);
    for (let i = 0; i < 200; i++) {
      const outcome = makePairs(["a", "b", "c", "d"], apart, seeded(i));
      for (const [x, y] of outcome.pairs) expect(apart(x, y)).toBe(true);
    }
  });

  it("shuffles uniformly enough that every position is reachable", () => {
    const random = seeded(3);
    const first = new Set<string>();
    for (let i = 0; i < 300; i++)
      first.add(shuffle(["a", "b", "c"], random)[0]!);
    expect(first.size).toBe(3);
  });
});

/** Largest number of pairs, found by trying every choice (small groups only). */
function bruteForceBest(
  ids: string[],
  allowed: (a: string, b: string) => boolean,
): number {
  if (ids.length < 2) return 0;
  const [first, ...rest] = ids as [string, ...string[]];
  let best = bruteForceBest(rest, allowed); // `first` stays unpaired
  rest.forEach((other, at) => {
    if (!allowed(first, other)) return;
    const without = rest.filter((_, index) => index !== at);
    best = Math.max(best, 1 + bruteForceBest(without, allowed));
  });
  return best;
}

describe("pairing with blocked relationships", () => {
  const blocked = (...edges: [string, string][]) => {
    const set = new Set(edges.map(([a, b]) => [a, b].sort().join("|")));
    return (a: string, b: string) => !set.has([a, b].sort().join("|"));
  };

  it("never pairs a blocked couple, whichever way the block was made", () => {
    const ids = ["a", "b", "c", "d"];
    const oneWay = (a: string, b: string) => !(a === "a" && b === "b");
    for (let seed = 1; seed < 200; seed++) {
      const { pairs } = makePairs(ids, oneWay, seeded(seed));
      for (const [x, y] of pairs) expect([x, y].sort().join()).not.toBe("a,b");
    }
  });

  it("pairs everyone when a greedy choice would strand two people", () => {
    // a-b is the only pair for a and for d; a greedy pick of b-c or c-d fails.
    const ids = ["a", "b", "c", "d"];
    const allowed = blocked(["a", "c"], ["a", "d"], ["b", "d"]);
    // allowed pairs: a-b, b-c, c-d  -> a-b and c-d is the only full pairing
    for (let seed = 1; seed < 300; seed++) {
      const { pairs, unpaired } = makePairs(ids, allowed, seeded(seed));
      expect(unpaired).toEqual([]);
      expect(pairs.map((p) => [...p].sort().join()).sort()).toEqual([
        "a,b",
        "c,d",
      ]);
    }
  });

  it("finds the full pairing around an odd cycle (a blossom)", () => {
    // Triangle a-b-c with tails c-d and a-e, plus d-f: a perfect pairing needs the triangle handled as a blossom.
    const ids = ["a", "b", "c", "d", "e", "f"];
    const allowed = (x: string, y: string) =>
      new Set(["a|b", "b|c", "a|c", "c|d", "a|e", "d|f"]).has(
        [x, y].sort().join("|"),
      );
    for (let seed = 1; seed < 200; seed++) {
      const { pairs, unpaired } = makePairs(ids, allowed, seeded(seed));
      expect(pairs).toHaveLength(3);
      expect(unpaired).toEqual([]);
    }
  });

  it("leaves a fully blocked person unpaired and pairs everyone else", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const allowed = (x: string, y: string) => x !== "e" && y !== "e";
    const { pairs, unpaired } = makePairs(ids, allowed, seeded(3));
    expect(unpaired).toEqual(["e"]);
    expect(pairs).toHaveLength(2);
  });

  it("an odd group with blocks still leaves only one person out when possible", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    const allowed = blocked(["a", "b"], ["c", "d"], ["e", "f"], ["a", "c"]);
    for (let seed = 1; seed < 200; seed++) {
      const { pairs, unpaired } = makePairs(ids, allowed, seeded(seed));
      expect(pairs).toHaveLength(3);
      expect(unpaired).toHaveLength(1);
      for (const [x, y] of pairs) expect(allowed(x, y)).toBe(true);
    }
  });

  it("matches the true maximum on 600 random block patterns", () => {
    const random = seeded(2026);
    for (let round = 0; round < 600; round++) {
      const size = 2 + random(9); // 2..10 people
      const ids = Array.from({ length: size }, (_, i) => `p${i}`);
      const chance = [0.15, 0.4, 0.7][random(3)]!;
      const edges = new Set<string>();
      for (let i = 0; i < size; i++)
        for (let j = i + 1; j < size; j++)
          if (random(1000) / 1000 < chance) edges.add(`p${i}|p${j}`);
      const allowed = (x: string, y: string) =>
        !edges.has([x, y].sort((m, n) => (m < n ? -1 : 1)).join("|"));
      const { pairs, unpaired } = makePairs(ids, allowed, random);
      expect(pairs).toHaveLength(bruteForceBest(ids, allowed));
      const seen = pairs.flat();
      expect(new Set(seen).size).toBe(seen.length);
      for (const [x, y] of pairs) expect(allowed(x, y)).toBe(true);
      expect(new Set([...seen, ...unpaired])).toEqual(new Set(ids));
    }
  });

  it("stays random among equally good pairings", () => {
    const ids = ["a", "b", "c", "d"];
    const seen = new Set<string>();
    const random = seeded(11);
    for (let i = 0; i < 400; i++)
      seen.add(
        makePairs(ids, () => true, random)
          .pairs.map((p) => [...p].sort().join())
          .sort()
          .join("/"),
      );
    expect(seen.size).toBe(3); // ab/cd, ac/bd, ad/bc
  });

  it("copes with a large group quickly", () => {
    const ids = Array.from({ length: 400 }, (_, i) => `p${i}`);
    const allowed = (x: string, y: string) =>
      Math.abs(Number(x.slice(1)) - Number(y.slice(1))) !== 1;
    const started = Date.now();
    const { pairs } = makePairs(ids, allowed, seeded(5));
    expect(pairs).toHaveLength(200);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("maximumMatching handles an empty and an edgeless graph", () => {
    expect(maximumMatching([])).toEqual([]);
    expect(maximumMatching([[], []])).toEqual([-1, -1]);
  });
});
