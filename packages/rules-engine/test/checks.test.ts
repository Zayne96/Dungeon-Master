import { describe, expect, it } from "vitest";
import { rollD20, check, attackRoll, resolveRollMode, contest, fixedFaces } from "../src/index.js";

describe("d20 tests", () => {
  it("takes the higher die with advantage and lower with disadvantage", () => {
    expect(rollD20({ mode: "advantage", modifier: 2 }, fixedFaces(5, 17))).toMatchObject({
      rolls: [5, 17],
      natural: 17,
      total: 19,
    });
    expect(rollD20({ mode: "disadvantage" }, fixedFaces(5, 17)).natural).toBe(5);
  });
  it("advantage and disadvantage cancel", () => {
    expect(resolveRollMode({ advantage: 3, disadvantage: 1 })).toBe("normal");
    expect(resolveRollMode({ advantage: true })).toBe("advantage");
    expect(resolveRollMode({ disadvantage: 1 })).toBe("disadvantage");
  });
  it("checks succeed on meeting the DC and ignore natural 20/1", () => {
    expect(check({ modifier: 3, dc: 15 }, fixedFaces(12)).success).toBe(true);
    expect(check({ modifier: 3, dc: 15 }, fixedFaces(11)).success).toBe(false);
    expect(check({ modifier: -5, dc: 30 }, fixedFaces(20)).success).toBe(false);
    expect(check({ modifier: 10, dc: 5 }, fixedFaces(1)).success).toBe(true);
  });
});

describe("attack rolls", () => {
  it("hits when meeting AC", () => {
    expect(attackRoll({ attackBonus: 5, targetAc: 15 }, fixedFaces(10)).hit).toBe(true);
    expect(attackRoll({ attackBonus: 5, targetAc: 15 }, fixedFaces(9)).hit).toBe(false);
  });
  it("natural 20 always hits and crits; natural 1 always misses", () => {
    const crit = attackRoll({ attackBonus: -10, targetAc: 30 }, fixedFaces(20));
    expect(crit).toMatchObject({ hit: true, isCritical: true });
    expect(attackRoll({ attackBonus: 50, targetAc: 5 }, fixedFaces(1)).hit).toBe(false);
  });
  it("supports expanded crit range (Champion)", () => {
    expect(
      attackRoll({ attackBonus: 0, targetAc: 25, critRange: 19 }, fixedFaces(19)),
    ).toMatchObject({ hit: true, isCritical: true });
  });
});

describe("contests", () => {
  it("ties go to the defender", () => {
    expect(contest({ modifier: 2 }, { modifier: 2 }, fixedFaces(10, 10)).winner).toBe("b");
    expect(contest({ modifier: 3 }, { modifier: 2 }, fixedFaces(10, 10)).winner).toBe("a");
  });
});
