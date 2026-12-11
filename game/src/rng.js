// Seeded randomness: one mulberry32 stream per purpose, derived from the run seed so the same
// seed always builds the same nine regions, the same clues, gear and foes. Pure functions only.

/** A mulberry32 generator: the same seed gives the same sequence, forever. */
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A small integer hash (FNV-1a) so (seed, purpose, index) always yields the same 32-bit stream seed. */
export function hash32(...parts) {
  let h = 2166136261 >>> 0;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= 0x1f;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function makeRandom(seed, ...purpose) {
  return createRandom(hash32(seed, ...purpose));
}

/** An integer in [lo, hi], both ends included. */
export function randInt(random, lo, hi) {
  return lo + Math.floor(random() * (hi - lo + 1));
}

export function pick(random, list) {
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/** Fisher-Yates on a copy: the input list is never mutated. */
export function shuffled(random, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The index of the nearest of `points` to (x, y), or -1 for none. */
export function nearestIndex(x, y, points) {
  let best = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const distance = Math.abs(points[i].x - x) + Math.abs(points[i].y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  return best;
}
