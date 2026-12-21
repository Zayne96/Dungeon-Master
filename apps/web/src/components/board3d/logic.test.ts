import { describe, expect, it } from "vitest";
import { generateMap, isPassable, tileAt } from "@dnd/mapgen";
import { foeModel, heroModel, reachable } from "./logic";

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
});
