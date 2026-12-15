/**
 * Random number source. Returns a float in [0, 1).
 * Every roll in the engine takes an Rng so that games can be replayed
 * deterministically from an event log and tests can be exact.
 */
export type Rng = () => number;

export const defaultRng: Rng = () => {
  const c = (globalThis as { crypto?: { getRandomValues(a: Uint32Array): Uint32Array } }).crypto;
  if (c?.getRandomValues) {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return buf[0]! / 0x1_0000_0000;
  }
  return Math.random();
};

/** Small, fast, seedable PRNG (mulberry32). Good enough for dice, not for crypto. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000;
  };
}

/** A face source that returns pre-set die faces in order (cycling), for tests and DM overrides. */
export function fixedFaces(...faces: number[]): (sides: number) => number {
  let i = 0;
  return (sides: number) => {
    const face = faces[i++ % faces.length]!;
    if (face < 1 || face > sides) throw new Error(`fixed face ${face} impossible on d${sides}`);
    return face;
  };
}

export function rollDie(sides: number, rng: Rng = defaultRng): number {
  if (!Number.isInteger(sides) || sides < 1) throw new Error(`invalid die: d${sides}`);
  return Math.floor(rng() * sides) + 1;
}
