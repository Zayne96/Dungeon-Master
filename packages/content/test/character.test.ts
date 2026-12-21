import { describe, expect, it } from "vitest";
import { deriveSheet, validateCharacter, type Character } from "@dnd/rules-engine";
import { defaultRuleset } from "../src/index.js";

const { ruleset } = defaultRuleset();

const fighter: Character = {
  id: "pc-1",
  name: "Brannoc",
  level: 1,
  raceId: "hill-dwarf",
  classId: "fighter",
  backgroundId: "acolyte",
  abilityMethod: "standard",
  baseScores: { str: 15, dex: 10, con: 14, int: 8, wis: 13, cha: 12 },
  chosenSkills: ["athletics", "perception"],
  equipment: [
    { item: "chain-mail", qty: 1, equipped: true },
    { item: "shield", qty: 1, equipped: true },
    { item: "longsword", qty: 1, equipped: true },
    { item: "light-crossbow", qty: 1 },
  ],
  gold: 15,
};

describe("deriveSheet: hill dwarf fighter", () => {
  const s = deriveSheet(fighter, ruleset);
  it("applies racial bonuses", () => {
    expect(s.scores).toMatchObject({ con: 16, wis: 14 });
    expect(s.modifiers).toMatchObject({ str: 2, con: 3, wis: 2 });
  });
  it("computes HP with dwarven toughness", () => {
    expect(s.maxHp).toBe(10 + 3 + 1);
  });
  it("computes AC from heavy armour and shield", () => {
    expect(s.armorClass).toEqual({ value: 18, breakdown: "16 Chain Mail + 2 shield" });
  });
  it("saves and skills include proficiency", () => {
    expect(s.savingThrows.str).toEqual({ proficient: true, modifier: 4 });
    expect(s.savingThrows.dex).toEqual({ proficient: false, modifier: 0 });
    expect(s.skills.religion).toMatchObject({ proficient: true, modifier: 1 });
    expect(s.skills.perception.modifier).toBe(4);
    expect(s.passivePerception).toBe(14);
  });
  it("builds weapon attacks", () => {
    expect(s.attacks.find((a) => a.itemId === "longsword")).toMatchObject({
      attackBonus: 4,
      damage: "1d8+2",
      versatileDamage: "1d10+2",
      ability: "str",
      range: "5 ft",
    });
    expect(s.attacks.find((a) => a.itemId === "light-crossbow")).toMatchObject({
      attackBonus: 2,
      damage: "1d8",
      range: "80/320 ft",
    });
  });
  it("keeps dwarf speed in heavy armour and has no warnings", () => {
    expect(s.speed).toBe(25);
    expect(s.warnings).toEqual([]);
    expect(s.spellcasting).toBeUndefined();
  });
  it("is a legal character", () => {
    expect(validateCharacter(fighter, ruleset)).toEqual([]);
  });
  it("uses average HP for later levels", () => {
    expect(deriveSheet({ ...fighter, level: 3 }, ruleset).maxHp).toBe(14 + 2 * (6 + 3 + 1));
    expect(deriveSheet({ ...fighter, level: 5 }, ruleset).proficiencyBonus).toBe(3);
  });
});

describe("deriveSheet: special cases", () => {
  it("monk unarmored defense uses WIS and finesse picks DEX", () => {
    const monk = deriveSheet(
      {
        ...fighter,
        raceId: "human",
        classId: "monk",
        baseScores: { str: 10, dex: 15, con: 13, int: 8, wis: 14, cha: 12 },
        chosenSkills: ["acrobatics", "stealth"],
        equipment: [{ item: "shortsword", qty: 1, equipped: true }],
      },
      ruleset,
    );
    expect(monk.armorClass.value).toBe(10 + 3 + 2);
    expect(monk.attacks[0]).toMatchObject({ ability: "dex", attackBonus: 5, damage: "1d6+3" });
  });
  it("barbarian keeps unarmored defense with a shield", () => {
    const b = deriveSheet(
      {
        ...fighter,
        raceId: "half-orc",
        classId: "barbarian",
        baseScores: { str: 15, dex: 14, con: 14, int: 8, wis: 10, cha: 12 },
        chosenSkills: ["athletics", "survival"],
        equipment: [{ item: "shield", qty: 1, equipped: true }],
      },
      ruleset,
    );
    // DEX 14 (+2), CON 14+1 = 15 (+2), shield +2
    expect(b.armorClass.value).toBe(10 + 2 + 2 + 2);
    expect(b.skills.intimidation.proficient).toBe(true);
  });
  it("wizard gets spellcasting numbers", () => {
    const w = deriveSheet(
      {
        ...fighter,
        raceId: "high-elf",
        classId: "wizard",
        baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
        chosenSkills: ["arcana", "history"],
        equipment: [{ item: "quarterstaff", qty: 1 }],
      },
      ruleset,
    );
    expect(w.spellcasting).toEqual({ ability: "int", saveDc: 13, attackBonus: 5 });
    expect(w.skills.perception.proficient).toBe(true);
  });
  it("warns when wearing armour without proficiency or strength", () => {
    const s = deriveSheet(
      {
        ...fighter,
        raceId: "human",
        classId: "wizard",
        baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
        chosenSkills: ["arcana", "history"],
      },
      ruleset,
    );
    expect(s.warnings.join(" ")).toMatch(/Not proficient with Chain Mail/);
    expect(s.speed).toBe(20);
  });
});

describe("validateCharacter", () => {
  it("requires half-elf free bonuses and extra skills", () => {
    const halfElf: Character = {
      ...fighter,
      raceId: "half-elf",
      chosenSkills: ["athletics", "perception", "stealth", "arcana"],
      chosenAbilityBonuses: { str: 1, con: 1 },
    };
    expect(validateCharacter(halfElf, ruleset)).toEqual([]);
    expect(
      validateCharacter({ ...halfElf, chosenAbilityBonuses: { cha: 1, con: 1 } }, ruleset).join(),
    ).toMatch(/cannot raise CHA/);
    expect(
      validateCharacter({ ...halfElf, chosenSkills: ["athletics", "perception"] }, ruleset).join(),
    ).toMatch(/Choose 4 skills/);
  });
  it("rejects skills the class doesn't offer and duplicates of background skills", () => {
    expect(
      validateCharacter({ ...fighter, chosenSkills: ["athletics", "arcana"] }, ruleset).join(),
    ).toMatch(/not offered/);
    expect(
      validateCharacter({ ...fighter, chosenSkills: ["athletics", "religion"] }, ruleset).join(),
    ).toMatch(/already know/);
  });
  it("needs a name", () => {
    expect(validateCharacter({ ...fighter, name: " " }, ruleset)).toContain(
      "Your hero needs a name",
    );
  });
});
