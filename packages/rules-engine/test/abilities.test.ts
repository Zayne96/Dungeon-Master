import { describe, expect, it } from "vitest";
import {
  abilityModifier,
  formatModifier,
  validatePointBuy,
  pointBuyCost,
  isStandardArrayAssignment,
  rollAbilityScores,
  fixedFaces,
  addScores,
  emptyScores,
  proficiencyBonus,
  levelForXp,
  xpToNextLevel,
} from "../src/index.js";

describe("ability modifiers", () => {
  it.each([
    [1, -5],
    [3, -4],
    [8, -1],
    [9, -1],
    [10, 0],
    [11, 0],
    [12, 1],
    [15, 2],
    [18, 4],
    [20, 5],
    [30, 10],
  ])("score %i -> %i", (score, mod) => expect(abilityModifier(score)).toBe(mod));
  it("formats with sign", () => {
    expect(formatModifier(3)).toBe("+3");
    expect(formatModifier(0)).toBe("+0");
    expect(formatModifier(-1)).toBe("-1");
  });
});

describe("point buy", () => {
  it("costs follow the SRD table", () => {
    expect([8, 9, 10, 11, 12, 13, 14, 15].map(pointBuyCost)).toEqual([0, 1, 2, 3, 4, 5, 7, 9]);
    expect(() => pointBuyCost(16)).toThrow();
  });
  it("accepts a legal 27-point spread", () => {
    const r = validatePointBuy({ str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 });
    expect(r).toEqual({ valid: true, spent: 27, errors: [] });
  });
  it("rejects overspend and out-of-range scores", () => {
    expect(validatePointBuy({ str: 15, dex: 15, con: 15, int: 15, wis: 8, cha: 8 }).valid).toBe(
      false,
    );
    expect(validatePointBuy({ str: 16, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }).valid).toBe(false);
  });
});

describe("other generation methods", () => {
  it("recognises standard array assignments", () => {
    expect(isStandardArrayAssignment({ str: 8, dex: 15, con: 14, int: 10, wis: 13, cha: 12 })).toBe(
      true,
    );
    expect(
      isStandardArrayAssignment({ str: 15, dex: 15, con: 14, int: 10, wis: 13, cha: 12 }),
    ).toBe(false);
  });
  it("rolls 4d6 drop lowest six times", () => {
    const rolls = rollAbilityScores(fixedFaces(6, 5, 4, 1));
    expect(rolls).toHaveLength(6);
    expect(rolls.every((r) => r.total === 15)).toBe(true);
    expect(rolls[0]!.terms[0]!.dice.filter((d) => !d.kept)).toEqual([
      { sides: 6, value: 1, kept: false },
    ]);
  });
  it("caps racial bonuses at 20", () => {
    expect(addScores({ ...emptyScores(), str: 19 }, { str: 2 }).str).toBe(20);
  });
});

describe("progression", () => {
  it("proficiency bonus by level", () => {
    expect([1, 4, 5, 8, 9, 12, 13, 16, 17, 20].map(proficiencyBonus)).toEqual([
      2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
    ]);
    expect(() => proficiencyBonus(0)).toThrow();
    expect(() => proficiencyBonus(21)).toThrow();
  });
  it("level from XP", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(299)).toBe(1);
    expect(levelForXp(300)).toBe(2);
    expect(levelForXp(355000)).toBe(20);
    expect(xpToNextLevel(250)).toBe(50);
    expect(xpToNextLevel(400000)).toBeNull();
  });
});
