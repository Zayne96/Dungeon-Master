import { describe, expect, it } from "vitest";
import {
  attackRollMode,
  abilityCheckMode,
  savingThrowEffect,
  isIncapacitated,
  speedMultiplier,
  spellSlots,
  maxSpellLevel,
  cantripDiceMultiplier,
  spellDice,
  xpForCr,
  encounterDifficulty,
} from "../src/index.js";

describe("conditions", () => {
  it("prone target: advantage in melee, disadvantage at range", () => {
    expect(attackRollMode([], ["prone"], { withinFive: true }).mode).toBe("advantage");
    expect(attackRollMode([], ["prone"], { ranged: true }).mode).toBe("disadvantage");
  });
  it("blinded attacker vs restrained target cancels out", () => {
    expect(attackRollMode(["blinded"], ["restrained"]).mode).toBe("normal");
  });
  it("hits on paralyzed targets within 5 ft auto-crit", () => {
    expect(attackRollMode([], ["paralyzed"], { withinFive: true })).toEqual({
      mode: "advantage",
      autoCritOnHit: true,
    });
    expect(
      attackRollMode([], ["paralyzed"], { ranged: true, withinFive: false }).autoCritOnHit,
    ).toBe(false);
  });
  it("poisoned gives disadvantage on checks; stunned auto-fails DEX saves", () => {
    expect(abilityCheckMode(["poisoned"])).toBe("disadvantage");
    expect(savingThrowEffect(["stunned"], "dex").autoFail).toBe(true);
    expect(savingThrowEffect(["stunned"], "wis").autoFail).toBe(false);
    expect(savingThrowEffect(["restrained"], "dex").mode).toBe("disadvantage");
  });
  it("incapacitation and speed", () => {
    expect(isIncapacitated(["stunned"])).toBe(true);
    expect(isIncapacitated(["prone"])).toBe(false);
    expect(speedMultiplier(["grappled"])).toBe(0);
  });
});

describe("spell slots", () => {
  it("full casters", () => {
    expect(spellSlots("full", 1).slice(0, 2)).toEqual([2, 0]);
    expect(spellSlots("full", 5).slice(0, 3)).toEqual([4, 3, 2]);
    expect(spellSlots("full", 20)).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
  });
  it("half casters start at level 2 and cap at 5th-level slots", () => {
    expect(spellSlots("half", 1).every((n) => n === 0)).toBe(true);
    expect(spellSlots("half", 2)[0]).toBe(2);
    expect(spellSlots("half", 5).slice(0, 2)).toEqual([4, 2]);
    expect(maxSpellLevel("half", 20)).toBe(5);
  });
  it("pact magic slots share one level", () => {
    expect(spellSlots("pact", 1)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(spellSlots("pact", 5)).toEqual([0, 0, 2, 0, 0, 0, 0, 0, 0]);
    expect(maxSpellLevel("pact", 11)).toBe(5);
  });
});

describe("spell dice", () => {
  it("scales cantrips with character level", () => {
    expect([1, 5, 11, 17].map(cantripDiceMultiplier)).toEqual([1, 2, 3, 4]);
    const firebolt = {
      level: 0,
      effect: { kind: "attack" as const, dice: "1d10", cantripScaling: true },
    };
    expect(spellDice(firebolt, { casterLevel: 11 })).toEqual({ dice: "3d10", count: 1 });
  });
  it("upcasts with per-slot dice and extra missiles", () => {
    const fireball = { level: 3, effect: { kind: "save" as const, dice: "8d6", perSlot: "1d6" } };
    expect(spellDice(fireball, { casterLevel: 5, slotLevel: 5 })?.dice).toBe("10d6");
    const missile = {
      level: 1,
      effect: { kind: "auto" as const, dice: "1d4+1", count: 3, countPerSlot: 1 },
    };
    expect(spellDice(missile, { casterLevel: 1, slotLevel: 3 })).toEqual({
      dice: "1d4+1",
      count: 5,
    });
  });
  it("adds the casting modifier to healing", () => {
    const cure = {
      level: 1,
      effect: { kind: "heal" as const, dice: "1d8", perSlot: "1d8", addModifier: true },
    };
    expect(spellDice(cure, { casterLevel: 3, slotLevel: 2, modifier: 3 })?.dice).toBe("2d8+3");
  });
});

describe("encounters", () => {
  it("xp by CR", () => {
    expect(xpForCr("1/4")).toBe(50);
    expect(xpForCr("5")).toBe(1800);
    expect(() => xpForCr("99")).toThrow();
  });
  it("rates difficulty with the group multiplier", () => {
    // 4 level-1 PCs vs 4 goblins: 200 xp * 2 = 400 -> deadly threshold 400
    expect(encounterDifficulty([1, 1, 1, 1], ["1/4", "1/4", "1/4", "1/4"])).toEqual({
      rawXp: 200,
      adjustedXp: 400,
      difficulty: "deadly",
    });
    expect(encounterDifficulty([3, 3, 3, 3], ["1/4", "1/4"]).difficulty).toBe("trivial");
    expect(encounterDifficulty([3, 3, 3, 3], ["1/4", "1/4", "1/4", "1/4"]).difficulty).toBe("easy");
  });
});
