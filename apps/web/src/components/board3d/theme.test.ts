import { describe, expect, it } from "vitest";
import { gradeFor, themeFor } from "./theme";

describe("themeFor", () => {
  it("reads the place from its name, then its description, then its kind", () => {
    const name = (kind: "dungeon" | "cave" | "town" | "wilderness", title: string, d = "") =>
      themeFor({ kind, title, description: d }).name;
    expect(name("cave", "The Frost Cave")).toBe("frost");
    expect(name("dungeon", "The Flooded Cellar", "An icy draught")).toBe("drowned");
    expect(name("dungeon", "Room 4", "Old tombs line the walls")).toBe("crypt");
    expect(name("wilderness", "A road")).toBe("wild");
    expect(name("dungeon", "A corridor")).toBe("stone");
  });
  it("does not mistake part of a word for a place", () => {
    expect(themeFor({ kind: "dungeon", title: "Beginning of the price" }).name).toBe("stone");
  });
});

describe("gradeFor", () => {
  it("reddens a losing fight and brightens a victory", () => {
    const calm = gradeFor({ fighting: false, hurt: 0, progress: 0 }, false);
    const fight = gradeFor({ fighting: true, hurt: 0.8, progress: 0 }, false);
    const won = gradeFor({ mood: "triumphant", fighting: false, hurt: 0, progress: 0 }, false);
    expect(fight.lean).toBeGreaterThan(calm.lean);
    expect(won.key).toBeGreaterThan(calm.key);
  });
  it("lets night fall outdoors as the tale goes on", () => {
    const f = { fighting: false, hurt: 0 };
    expect(gradeFor({ ...f, progress: 1 }, true).key).toBeLessThan(
      gradeFor({ ...f, progress: 0 }, true).key,
    );
  });
});
