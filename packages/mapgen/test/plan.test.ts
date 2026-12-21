import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { findPath, generateMap, isPassable, planScene, seedFrom, tileAt, T } from "../src/index";

// Boards from before scene plans existed: saved games must keep them.
const BEFORE: Record<string, string> = {
  "dungeon:1": "53de631d8ebc",
  "dungeon:7": "94302e7eb78e",
  "dungeon:42": "4902f0d69c6e",
  "cave:1": "0ff9e035d240",
  "cave:42": "046e7be5afef",
  "town:7": "25549a5b24c8",
  "town:99999": "0fa8efaaeaa7",
  "wilderness:42": "56d0abf4fef4",
  "wilderness:123456789": "8c64ffab14fc",
};

describe("scene plans", () => {
  it("leave maps without a plan exactly as they were", () => {
    for (const [k, hash] of Object.entries(BEFORE)) {
      const [kind, seed] = k.split(":") as [string, string];
      for (const plan of [undefined, {}, { nonsense: 1 }]) {
        const m = generateMap(kind, Number(seed), plan);
        expect(createHash("sha1").update(JSON.stringify(m)).digest("hex").slice(0, 12)).toBe(hash);
      }
    }
  });

  it("read the kind of place and its contents from a scene's words", () => {
    expect(
      planScene(
        "The Flooded Crypt. Black water fills the tomb; an altar stands under the statues.",
      ),
    ).toEqual({
      kind: "dungeon",
      plan: { water: "lots", features: ["altar", "statue"] },
    });
    expect(planScene("A goblin camp in the thick forest by the river road").kind).toBe(
      "wilderness",
    );
    expect(planScene("The village market square at noon").plan.light).toBe("bright");
    expect(planScene("A narrow cave mouth, pitch black").kind).toBe("cave");
    expect(planScene("A conversation over tea").kind).toBe("none");
  });

  it("put what the scene asks for on the map, reachable from the start", () => {
    for (const kind of ["dungeon", "cave", "town", "wilderness"]) {
      const m = generateMap(kind, 31337, { features: ["altar", "throne", "bookshelf", "bed"] });
      for (const f of ["altar", "throne", "bookshelf", "bed"])
        expect(
          m.features.some((x) => x.type === f),
          `${kind} ${f}`,
        ).toBe(true);
      const start = m.start[0]!;
      for (const f of m.features.filter((x) => ["altar", "throne"].includes(x.type)))
        expect(findPath(m, start, f), `${kind} reach ${f.type}`).not.toBeNull();
    }
  });

  it("follow size, water and light", () => {
    const passable = (m: ReturnType<typeof generateMap>) => m.tiles.filter(isPassable).length;
    const small = generateMap("dungeon", 5, { size: "small" });
    const large = generateMap("dungeon", 5, { size: "large" });
    expect(small.rooms.length).toBeLessThan(large.rooms.length);
    expect(passable(generateMap("cave", 5, { size: "small" }))).toBeLessThan(
      passable(generateMap("cave", 5)),
    );
    const dry = generateMap("wilderness", 5, { water: "none" });
    expect(dry.tiles.some((t) => t === T.water || t === T.deep)).toBe(false);
    const wet = (m: ReturnType<typeof generateMap>) =>
      m.tiles.filter((t) => t === T.water || t === T.deep).length;
    expect(wet(generateMap("dungeon", 5, { water: "lots" }))).toBeGreaterThan(
      wet(generateMap("dungeon", 5)),
    );
    expect(generateMap("dungeon", 5, { light: "dark" }).lights.length).toBe(1);
    expect(generateMap("dungeon", 5, { light: "dark" }).light).toBe("dark");
    // Still a playable board.
    for (const m of [small, large, dry])
      expect(isPassable(tileAt(m, m.start[0]!.x, m.start[0]!.y))).toBe(true);
  });

  it("seed a place by its name, so returning finds the same room", () => {
    expect(seedFrom("book:the-crypt")).toBe(seedFrom("book:the-crypt"));
    expect(seedFrom("book:the-crypt")).not.toBe(seedFrom("book:the-well"));
  });
});
