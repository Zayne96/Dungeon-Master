import { describe, expect, it } from "vitest";
import { generateMap, isPassable, tileAt } from "@dnd/mapgen";
import { folkModel, foeModel, heroModel, reachable, spellColor } from "./logic";
import { readBlow } from "./stage";

describe("3D board helpers", () => {
  it("casts each class as a miniature", () => {
    expect(heroModel("fighter")).toBe("Knight");
    expect(heroModel("barbarian")).toBe("Barbarian");
    expect(heroModel("rogue")).toBe("Rogue_Hooded");
    expect(heroModel("wizard")).toBe("Mage");
    expect(foeModel("cultist").model).toBe("Skeleton_Mage");
    expect(foeModel("goblin").model).toBe("Skeleton_Rogue");
    expect(foeModel("goblin").tint).toBeDefined();
    expect(foeModel("skeleton").model).toBe("Skeleton_Warrior");
  });

  it("only reaches open squares within the hero's speed", () => {
    const m = generateMap("dungeon", 7);
    const from = m.start[0]!;
    const cells = reachable(m, from, 6, () => false);
    expect(cells.length).toBeGreaterThan(5);
    for (const c of cells) {
      expect(isPassable(tileAt(m, c.x, c.y))).toBe(true);
      expect(Math.max(Math.abs(c.x - from.x), Math.abs(c.y - from.y))).toBeLessThanOrEqual(6);
    }
    expect(cells.some((c) => c.x === from.x && c.y === from.y)).toBe(false);
    expect(reachable(m, from, 0, () => false)).toEqual([]);
  });

  it("casts townsfolk the same way every time, soldiers as knights", () => {
    expect(folkModel("Captain Bjorn").model).toBe("Knight");
    expect(folkModel("Agnes")).toEqual(folkModel("Agnes"));
  });

  it("colours spells, not steel", () => {
    expect(spellColor("Fire Bolt")).toBeDefined();
    expect(spellColor("Longsword")).toBeUndefined();
    expect(spellColor(undefined)).toBeUndefined();
  });

  it("reads who struck whom from the story", () => {
    const who = [
      { id: "h", name: "Ilyra" },
      { id: "f", name: "Skeleton 1" },
    ];
    expect(
      readBlow(
        { kind: "roll", speaker: "Ilyra", text: "Attack: Quarterstaff vs Skeleton 1: 17" },
        who,
      ),
    ).toEqual({ from: "h", to: "f", spell: "Quarterstaff" });
    expect(readBlow({ kind: "narration", speaker: "DM", text: "Rain falls." }, who)).toBeNull();
  });
});
