import { describe, expect, it } from "vitest";
import { deriveSheet, validateCharacter } from "@dnd/rules-engine";
import { READY_HEROES, defaultRuleset, takeReadyHero } from "../src/index.js";

const { ruleset } = defaultRuleset();

describe("ready heroes", () => {
  it.each(READY_HEROES.map((r) => [r.character.name, r] as const))(
    "%s is a legal hero with a weapon and known gear",
    (_name, { character, pitch }) => {
      expect(validateCharacter(character, ruleset)).toEqual([]);
      const sheet = deriveSheet(character, ruleset);
      expect(sheet.attacks.length).toBeGreaterThan(0);
      expect(sheet.armorClass.value).toBeGreaterThanOrEqual(12);
      for (const e of character.equipment) expect(ruleset.items[e.item], e.item).toBeTruthy();
      expect(pitch.length).toBeLessThan(60);
    },
  );

  it("gives each player their own copy", () => {
    const a = takeReadyHero("ready-pip", "x1")!;
    a.equipment.pop();
    expect(takeReadyHero("ready-pip", "x2")!.equipment.length).toBe(a.equipment.length + 1);
    expect(a.id).toBe("x1");
    expect(takeReadyHero("nobody", "x3")).toBeNull();
  });
});
