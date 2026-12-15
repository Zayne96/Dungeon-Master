import { describe, it, expect } from "vitest";
import { defaultRuleset } from "@dnd/content";
import { validateCharacter } from "@dnd/rules-engine";
import { importBook, readAdventure } from "./upload";
import { recruit } from "./party";
describe("adventure uploads", () => {
  it("splits locations and keeps the pack id stable", () => {
    const md =
      "# Journey\n## 1. The Tavern\nA warm hearth.\n## Bazaar\nThe stalls are closed.\nRoom 3: Ice cave\nAn icy stream.";
    const book = readAdventure("Voyage", md);
    expect(book.chapters[0]!.scenes.map((s) => s.map)).toEqual(["dungeon", "town", "cave"]);
    expect(book.id).toBe(readAdventure("Voyage", md).id);
  });
  it("keeps repeated headings distinct for the scripted DM", () => {
    const book = readAdventure("Crypt", "CELLAR\nA chest.\nCELLAR\nA shrine.");
    expect(book.chapters[0]!.scenes.map((s) => s.title)).toEqual(["CELLAR", "CELLAR (2)"]);
  });
  it("supports unstructured plain text and rejects empty scans", () => {
    expect(
      readAdventure("Letters", "A path winds into the woods.").chapters[0]!.scenes[0]!.map,
    ).toBe("wilderness");
    expect(() => readAdventure("Scan", "  ")).toThrow(/No readable text/);
  });
  it("validates campaign JSON without losing authored encounters", async () => {
    const story = {
      title: "The glade",
      id: "glade",
      summary: "An ambush",
      chapters: [
        {
          title: "I",
          summary: "I",
          scenes: [
            {
              title: "Forest",
              description: "Howling",
              map: "wilderness",
              encounters: [{ monsterId: "wolf", count: 2 }],
            },
          ],
        },
      ],
    };
    const f = new File([JSON.stringify(story)], "book.json");
    const pack = await importBook(f);
    expect(pack.campaigns[0]!.chapters[0]!.scenes[0]!.encounters).toEqual([
      { monsterId: "wolf", count: 2 },
    ]);
  });
  it("creates playable starter heroes", () => {
    const { ruleset } = defaultRuleset();
    for (const c of recruit(ruleset)) expect(validateCharacter(c, ruleset), c.name).toEqual([]);
  });
});
