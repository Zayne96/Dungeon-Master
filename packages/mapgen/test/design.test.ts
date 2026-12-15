import { describe, it, expect } from "vitest";
import { generateMap, findPath, planScene, sceneSeed, isPassable, tileAt } from "../src/index.js";

describe("campaign scenery", () => {
  it("uses authored terrain first and avoids false matches in the opening mill", () => {
    const { tags } = planScene(
      "The Tallow Mill",
      "A trapdoor to the flooded cellars. A hidden chest.",
    );
    expect(tags).toEqual(expect.arrayContaining(["mill", "hatch", "water"]));
    expect(tags).not.toContain("prison");
    expect(tags).not.toContain("chest");
    expect(planScene("Crypt", "A cave.", "town").kind).toBe("town");
    expect(planScene("Desert bazaar", "").tags).toContain("sand");
    expect(sceneSeed("one", 1, "gate")).not.toBe(sceneSeed("one", 2, "gate"));
  });
  for (const [title, body, kind, items] of [
    [
      "Snowy Forest",
      "A bridge crosses a river beside a campfire.",
      "wilderness",
      ["bridge", "campfire"],
    ],
    ["Sunken chapel", "The bell rings.", "dungeon", ["rug", "altar", "bell"]],
    ["Library", "An old archive.", "dungeon", ["shelf"]],
    ["Tombs", "A crypt.", "dungeon", ["tomb"]],
    ["Town market", "A street of stalls.", "town", ["stall"]],
    ["Ice cave", "A crystal grotto.", "cave", ["crystal"]],
  ] as const) {
    it(title + " generates matching scenery and a playable entry", () => {
      const plan = planScene(title, body);
      expect(plan.kind).toBe(kind);
      const seed = sceneSeed("book", 1, title);
      const m = generateMap(plan.kind, seed, plan.tags);
      expect(m).toEqual(generateMap(plan.kind, seed, plan.tags));
      expect(m.features.map((f) => f.type)).toEqual(expect.arrayContaining([...items]));
      for (const id of [seed, 1, 17, 42, 324]) {
        const map = generateMap(plan.kind, id, plan.tags);
        for (const pt of map.start) expect(isPassable(tileAt(map, pt.x, pt.y))).toBe(true);
        expect(findPath(map, map.start[0]!, map.foes[0]!)).not.toBeNull();
        expect(new Set(map.start.map((p) => p.x + "," + p.y)).size).toBe(map.start.length);
      }
    });
  }
});
