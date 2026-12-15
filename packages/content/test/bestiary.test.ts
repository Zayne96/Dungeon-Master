import { describe, expect, it } from "vitest";
import { diceStats, spellDice, xpForCr, CONDITIONS } from "@dnd/rules-engine";
import { defaultRuleset } from "../src/index.js";

const { ruleset } = defaultRuleset();

describe("SRD spells", () => {
  it("loads a useful spell list for every caster", () => {
    expect(Object.keys(ruleset.spells).length).toBeGreaterThanOrEqual(50);
    for (const c of [
      "bard",
      "cleric",
      "druid",
      "paladin",
      "ranger",
      "sorcerer",
      "warlock",
      "wizard",
    ]) {
      expect(
        Object.values(ruleset.spells).some((s) => s.classes.includes(c) && s.level <= 1),
        c,
      ).toBe(true);
    }
  });
  it("every damage/heal effect has parseable dice", () => {
    for (const s of Object.values(ruleset.spells)) {
      if (s.effect?.dice) expect(() => diceStats(s.effect!.dice!), s.id).not.toThrow();
      if (s.effect?.perSlot) expect(() => diceStats(s.effect!.perSlot!), s.id).not.toThrow();
    }
  });
  it("fireball upcasts correctly", () => {
    expect(spellDice(ruleset.spells.fireball!, { casterLevel: 9, slotLevel: 4 })?.dice).toBe("9d6");
  });
  it("covers every condition", () => {
    for (const c of CONDITIONS) expect(ruleset.conditions[c], c).toBeTruthy();
  });
});

describe("SRD monsters", () => {
  it("have valid hit dice, CR and attack damage", () => {
    expect(Object.keys(ruleset.monsters).length).toBeGreaterThanOrEqual(20);
    for (const m of Object.values(ruleset.monsters)) {
      expect(diceStats(m.hp).average, m.id).toBeGreaterThan(0);
      expect(() => xpForCr(m.cr), m.id).not.toThrow();
      for (const a of m.actions)
        if (a.damage) expect(() => diceStats(a.damage!), `${m.id}:${a.name}`).not.toThrow();
    }
  });
  it("goblin average HP is 7", () => {
    expect(diceStats(ruleset.monsters.goblin!.hp).average).toBe(7);
  });
});
