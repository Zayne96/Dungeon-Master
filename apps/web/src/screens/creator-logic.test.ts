import { describe, expect, it } from "vitest";
import { validateCharacter } from "@dnd/rules-engine";
import { defaultRuleset } from "@dnd/content";
import {
  assignSlot,
  baseScores,
  draftToCharacter,
  emptyDraft,
  suggestedPointBuy,
  suggestedSlots,
} from "./creator-logic";

const { ruleset } = defaultRuleset();

describe("creator logic", () => {
  it("suggests the highest scores for class priorities", () => {
    const wizard = ruleset.classes.wizard!;
    const slots = suggestedSlots([15, 14, 13, 12, 10, 8], wizard);
    expect(baseScores({ ...emptyDraft(), slots })).toMatchObject({ int: 15, con: 14 });
    expect(suggestedPointBuy(wizard)).toMatchObject({ int: 15, con: 14 });
  });
  it("swaps values when assigning a taken slot", () => {
    const d = emptyDraft();
    const slots = assignSlot(d.slots, "cha", d.slots.str);
    expect(baseScores({ ...d, slots })).toMatchObject({ cha: 15, str: 8 });
  });
  it("turns a finished draft into a legal, auto-equipped character", () => {
    const fighter = ruleset.classes.fighter!;
    const d = {
      ...emptyDraft(),
      raceId: "human",
      classId: "fighter",
      backgroundId: "acolyte",
      slots: suggestedSlots([15, 14, 13, 12, 10, 8], fighter),
      chosenSkills: ["athletics", "perception"] as const,
      kitId: "knight-kit",
      name: "Aldric",
    };
    const c = draftToCharacter({ ...d, chosenSkills: [...d.chosenSkills] }, ruleset, "x");
    expect(validateCharacter(c, ruleset)).toEqual([]);
    expect(c.equipment.filter((e) => e.equipped).map((e) => e.item)).toEqual([
      "chain-mail",
      "longsword",
      "shield",
    ]);
    expect(c.gold).toBe(15);
  });
});
