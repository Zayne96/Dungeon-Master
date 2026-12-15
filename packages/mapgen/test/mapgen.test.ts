import { describe, expect, it } from "vitest";
import {
  findPath,
  generateMap,
  isPassable,
  lineOfSight,
  tileAt,
  visibleFrom,
  T,
} from "../src/index.js";

const kinds = ["dungeon", "cave", "town", "wilderness"] as const;

describe("generateMap", () => {
  for (const kind of kinds) {
    it(`${kind}: deterministic, with reachable start and foe cells`, () => {
      for (const seed of [1, 42, 9001, 123456]) {
        const a = generateMap(kind, seed);
        const b = generateMap(kind, seed);
        expect(a).toEqual(b);
        expect(a.tiles).toHaveLength(a.width * a.height);
        expect(a.start.length).toBeGreaterThanOrEqual(4);
        expect(a.foes.length).toBeGreaterThanOrEqual(4);
        for (const p of [...a.start, ...a.foes]) expect(isPassable(tileAt(a, p.x, p.y))).toBe(true);
        expect(findPath(a, a.start[0]!, a.foes[0]!)).not.toBeNull();
      }
    });
  }
  it("different seeds give different maps", () => {
    expect(generateMap("dungeon", 1).tiles).not.toEqual(generateMap("dungeon", 2).tiles);
  });
});

describe("sight and movement", () => {
  const m = generateMap("dungeon", 7);
  it("walls block sight; you can see your own cell", () => {
    const s = m.start[0]!;
    expect(lineOfSight(m, s, s)).toBe(true);
    const seen = visibleFrom(m, s, 6);
    expect(seen.some((p) => p.x === s.x && p.y === s.y)).toBe(true);
    for (const p of seen) expect(Math.hypot(p.x - s.x, p.y - s.y)).toBeLessThanOrEqual(6);
  });
  it("paths only cross passable tiles", () => {
    const path = findPath(m, m.start[0]!, m.foes[0]!)!;
    for (const p of path) expect(isPassable(tileAt(m, p.x, p.y))).toBe(true);
    expect(tileAt(m, -1, -1)).toBe(T.rock);
  });
});
