import { describe, expect, it } from "vitest";
import { PieceMotion } from "./piece";

const run = (p: PieceMotion, secs: number, each?: () => void) => {
  for (let t = 0; t < secs; t += 1 / 30) {
    p.update(1 / 30);
    each?.();
  }
};
const lean = (p: PieceMotion) => Math.hypot(p.tiltX, p.tiltZ);

describe("a playing piece", () => {
  it("hops square by square, touching down on each, and ends exactly on the last", () => {
    const taps: string[] = [];
    const p = new PieceMotion({ x: 0, z: 0 }, (s) => taps.push(s));
    p.walk([
      { x: 2, z: 0 },
      { x: 4, z: 0 },
      { x: 4, z: 2 },
    ]);
    let high = 0;
    run(p, 1.5, () => (high = Math.max(high, p.y)));
    expect(taps).toEqual(["tap", "tap", "tap"]);
    expect([p.x, p.y, p.z]).toEqual([4, 0, 2]);
    expect(high).toBeGreaterThan(0.5);
  });

  it("wobbles after landing, then stands still", () => {
    const p = new PieceMotion({ x: 0, z: 0 });
    p.walk([{ x: 2, z: 0 }]);
    run(p, 0.45);
    expect(lean(p)).toBeGreaterThan(0.02);
    run(p, 3);
    expect(lean(p)).toBeLessThan(0.005);
    expect(p.squash).toBeCloseTo(1, 2);
  });

  it("strikes and comes back to its own square, landing one blow", () => {
    const p = new PieceMotion({ x: 1, z: 1 });
    let hits = 0;
    p.strike({ x: 3, z: 1 }, () => hits++);
    let far = 0;
    run(p, 1.2, () => (far = Math.max(far, p.x)));
    expect(hits).toBe(1);
    expect(far).toBeGreaterThan(1.5);
    expect(p.x).toBeCloseTo(1, 5);
  });

  it("topples and stays down until it is helped up", () => {
    const p = new PieceMotion({ x: 0, z: 0 });
    p.topple({ x: 2, z: 0 });
    run(p, 3);
    expect(lean(p)).toBeCloseTo(1.42, 2);
    p.rise();
    run(p, 3);
    expect(lean(p)).toBeLessThan(0.01);
  });

  it("holds what comes next until it has arrived, at any speed", () => {
    const p = new PieceMotion({ x: 0, z: 0 });
    let there = -1;
    p.walk([
      { x: 2, z: 0 },
      { x: 4, z: 0 },
    ]);
    p.update(1 / 30);
    p.after(() => (there = p.x));
    p.update(3);
    expect(there).toBe(4);
  });
});
