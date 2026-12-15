import { describe, expect, it } from "vitest";
import {
  parseDice,
  roll,
  diceStats,
  critNotation,
  fixedFaces,
  seededRng,
  DiceNotationError,
  formatRoll,
} from "../src/index.js";

describe("parseDice", () => {
  it("parses common notation", () => {
    expect(parseDice("2d6+3").terms).toEqual([
      { kind: "dice", sign: 1, count: 2, sides: 6 },
      { kind: "const", sign: 1, value: 3 },
    ]);
    expect(parseDice("d20").terms[0]).toMatchObject({ count: 1, sides: 20 });
    expect(parseDice("d%").terms[0]).toMatchObject({ sides: 100 });
    expect(parseDice(" 1d8 - 1 ").terms[1]).toEqual({ kind: "const", sign: -1, value: 1 });
  });
  it("normalises drop to keep", () => {
    expect(parseDice("4d6dl1").terms[0]).toMatchObject({ keep: { mode: "kh", n: 3 } });
    expect(parseDice("2d20kl1").terms[0]).toMatchObject({ keep: { mode: "kl", n: 1 } });
  });
  it.each(["", "2d", "d", "abc", "2d6++3", "5d6kh9", "0d6", "1d0"])("rejects %j", (bad) => {
    expect(() => parseDice(bad)).toThrow(DiceNotationError);
  });
});

describe("roll", () => {
  it("totals dice and constants", () => {
    const r = roll("2d6+3", fixedFaces(4, 5));
    expect(r.total).toBe(12);
    expect(r.terms[0]!.dice.map((d) => d.value)).toEqual([4, 5]);
  });
  it("keeps highest / lowest and marks dropped dice", () => {
    const r = roll("4d6kh3", fixedFaces(1, 6, 3, 5));
    expect(r.total).toBe(14);
    expect(r.terms[0]!.dice.map((d) => d.kept)).toEqual([false, true, true, true]);
    expect(roll("2d20kl1", fixedFaces(17, 4)).total).toBe(4);
  });
  it("subtracts negative dice terms", () => {
    expect(roll("10-1d4", fixedFaces(3)).total).toBe(7);
  });
  it("stays within bounds for seeded rolls", () => {
    const rng = seededRng(42);
    for (let i = 0; i < 2000; i++) {
      const t = roll("3d6", rng).total;
      expect(t).toBeGreaterThanOrEqual(3);
      expect(t).toBeLessThanOrEqual(18);
    }
  });
  it("is deterministic per seed", () => {
    expect(roll("8d6", seededRng(7)).total).toBe(roll("8d6", seededRng(7)).total);
  });
  it("is roughly fair", () => {
    const rng = seededRng(1);
    const counts = new Array(7).fill(0);
    for (let i = 0; i < 60000; i++) counts[roll("1d6", rng).total]++;
    for (let f = 1; f <= 6; f++) expect(Math.abs(counts[f] - 10000)).toBeLessThan(500);
  });
  it("formats a roll readably", () => {
    expect(formatRoll(roll("2d6+1", fixedFaces(2, 6)))).toBe("[2, 6] +1 = 9");
  });
});

describe("diceStats", () => {
  it("computes min/max/average", () => {
    expect(diceStats("2d6+3")).toEqual({ min: 5, max: 15, average: 10 });
    expect(diceStats("1d20-2")).toEqual({ min: -1, max: 18, average: 8.5 });
  });
  it("computes the exact average of 4d6 drop lowest", () => {
    expect(diceStats("4d6kh3").average).toBeCloseTo(12.2446, 3);
  });
});

describe("critNotation", () => {
  it("doubles dice but not modifiers", () => {
    expect(critNotation("1d8+3")).toBe("2d8+3");
    expect(critNotation("2d6+1d4-1")).toBe("4d6+2d4-1");
  });
});
