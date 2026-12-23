import { randomInt } from "node:crypto";

export type RandomBelow = (limit: number) => number;

/** Fisher-Yates with a uniform source: every order is equally likely. */
export function shuffle<T>(
  items: readonly T[],
  random: RandomBelow = (limit) => randomInt(limit),
): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = random(index + 1);
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

export interface PairingOutcome {
  pairs: [string, string][];
  /** Zero or one id without blocks; blocked people may add more. */
  unpaired: string[];
}

/**
 * Splits people into pairs at random with as many pairs as the allowed
 * relationships make possible. Nobody is paired with themselves or twice, and
 * nobody is paired with someone `canPair` refuses (either direction). With an
 * odd count, or when blocks leave someone with no partner, those people stay
 * unpaired rather than being forced together.
 *
 * It starts from a random greedy matching, so the outcome is random, then
 * improves it with Edmonds' blossom algorithm until no larger set of pairs
 * exists. Plain greedy matching can strand people when a different choice
 * earlier would have paired them all.
 */
export function makePairs(
  ids: readonly string[],
  canPair: (a: string, b: string) => boolean = () => true,
  random?: RandomBelow,
): PairingOutcome {
  const people = shuffle([...new Set(ids)], random);
  const count = people.length;
  const allowed = (a: number, b: number): boolean =>
    canPair(people[a]!, people[b]!) && canPair(people[b]!, people[a]!);
  const adjacent: number[][] = people.map(() => []);
  for (let a = 0; a < count; a += 1)
    for (let b = a + 1; b < count; b += 1)
      if (allowed(a, b)) {
        adjacent[a]!.push(b);
        adjacent[b]!.push(a);
      }
  const partner = maximumMatching(adjacent);
  const pairs: [string, string][] = [];
  const unpaired: string[] = [];
  people.forEach((id, index) => {
    const other = partner[index]!;
    if (other < 0) unpaired.push(id);
    else if (index < other) pairs.push([id, people[other]!]);
  });
  return { pairs, unpaired };
}

/**
 * Maximum matching in a general graph (Edmonds' blossom algorithm). Returns
 * each vertex's partner, or -1. Vertices are matched greedily in their given
 * order first, then augmenting paths are found for whoever is left.
 */
export function maximumMatching(adjacent: readonly number[][]): number[] {
  const n = adjacent.length;
  const match = new Array<number>(n).fill(-1);
  for (let v = 0; v < n; v += 1) {
    if (match[v]! >= 0) continue;
    const free = adjacent[v]!.find((other) => match[other]! < 0);
    if (free !== undefined) {
      match[v] = free;
      match[free] = v;
    }
  }

  const parent = new Array<number>(n);
  const base = new Array<number>(n);
  const used = new Array<boolean>(n);
  const blossom = new Array<boolean>(n);

  const lca = (first: number, second: number): number => {
    const seen = new Array<boolean>(n).fill(false);
    let a = first;
    for (;;) {
      a = base[a]!;
      seen[a] = true;
      if (match[a]! < 0) break;
      a = parent[match[a]!]!;
    }
    let b = second;
    for (;;) {
      b = base[b]!;
      if (seen[b]) return b;
      b = parent[match[b]!]!;
    }
  };

  const markPath = (start: number, root: number, child: number): void => {
    let v = start;
    let next = child;
    while (base[v] !== root) {
      blossom[base[v]!] = true;
      blossom[base[match[v]!]!] = true;
      parent[v] = next;
      next = match[v]!;
      v = parent[match[v]!]!;
    }
  };

  const findPath = (root: number): number => {
    used.fill(false);
    parent.fill(-1);
    for (let i = 0; i < n; i += 1) base[i] = i;
    used[root] = true;
    const queue = [root];
    for (let head = 0; head < queue.length; head += 1) {
      const v = queue[head]!;
      for (const to of adjacent[v]!) {
        if (base[v] === base[to] || match[v] === to) continue;
        if (to === root || (match[to]! >= 0 && parent[match[to]!]! >= 0)) {
          const top = lca(v, to);
          blossom.fill(false);
          markPath(v, top, to);
          markPath(to, top, v);
          for (let i = 0; i < n; i += 1) {
            if (!blossom[base[i]!]) continue;
            base[i] = top;
            if (!used[i]) {
              used[i] = true;
              queue.push(i);
            }
          }
        } else if (parent[to]! < 0) {
          parent[to] = v;
          if (match[to]! < 0) return to;
          used[match[to]!] = true;
          queue.push(match[to]!);
        }
      }
    }
    return -1;
  };

  for (let root = 0; root < n; root += 1) {
    if (match[root]! >= 0) continue;
    let v = findPath(root);
    while (v >= 0) {
      const before = parent[v]!;
      const next = match[before]!;
      match[v] = before;
      match[before] = v;
      v = next;
    }
  }
  return match;
}
