import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parsePack } from "@dnd/content";
import {
  bookFromHeadings,
  bookFromOutline,
  scenesFromText,
  extractText,
  personalPack,
  sliceByMarkers,
  splitByHeadings,
  type Outline,
} from "../src/import.js";

const sample = `The Lost Mine of Somewhere

A short adventure for four heroes. Goblins have taken the road and the miners are missing, and someone must go.

Chapter 1: The Ambush
Goblins wait on the road. There are four of them and they hate horses.

Chapter 2: The Hideout
A cave with a stream. The goblin boss sits on a pile of loot.

Chapter 3: The Town
The heroes reach town, where the mayor needs help.`;

describe("adventure importer", () => {
  it("splits a book on its chapter headings", () => {
    const parts = splitByHeadings(sample);
    expect(parts.map((p) => p.title)).toEqual([
      "Chapter 1: The Ambush",
      "Chapter 2: The Hideout",
      "Chapter 3: The Town",
    ]);
    expect(parts[1]!.text).toMatch(/goblin boss/);
  });

  it("splits Markdown on its headings", () => {
    const parts = splitByHeadings("# One\nfirst\n# Two\nsecond");
    expect(parts.map((p) => p.title)).toEqual(["One", "Two"]);
  });

  it("cuts the original text where Claude says each chapter starts", () => {
    const [a, b, c] = sliceByMarkers(sample, [
      "CHAPTER 1 - The Ambush",
      "Chapter 2: The Hideout",
      "nowhere",
    ]);
    expect(a).toMatch(/^Chapter 1: The Ambush[\s\S]*horses\.$/);
    expect(b).toMatch(/goblin boss[\s\S]*mayor/);
    expect(c).toBe("");
  });

  it("builds a personal book that loads as a pack", async () => {
    const dir = mkdtempSync(join(tmpdir(), "imp-"));
    const file = join(dir, "lost-mine.md");
    writeFileSync(file, sample);
    const book = bookFromHeadings("Lost Mine", await extractText(file));
    expect(book).toMatchObject({ id: "lost-mine", personal: true });
    expect(book.chapters).toHaveLength(3);
    const pack = parsePack(JSON.parse(JSON.stringify(personalPack(book))));
    expect(pack.ok).toBe(true);
  });

  it("turns Claude's outline into a book with the book's own text", () => {
    const outline: Outline = {
      title: "Lost Mine",
      summary: "Goblins on the road.",
      levels: "1-3",
      tone: "classic",
      hooks: ["A job offer"],
      npcs: [{ name: "Mayor", role: "mayor", description: "worried", wants: "" }],
      chapters: [
        {
          title: "Ambush",
          firstLine: "Chapter 1: The Ambush",
          summary: "Goblins attack.",
          goal: "Survive",
          scenes: [
            {
              title: "Road",
              description: "A muddy road.",
              map: "wilderness",
              layout: {
                size: "medium",
                water: "some",
                density: "dense",
                light: "dim",
                features: ["campfire"],
              },
              ambience: "forest",
              npcs: [],
              encounters: [{ monsterId: "goblin", count: 4, note: "" }],
              secrets: [],
              treasure: [],
            },
          ],
        },
      ],
    };
    const book = bookFromOutline(outline, sample);
    expect(book.chapters[0]!.text).toMatch(/hate horses/);
    expect(book.chapters[0]!.scenes[0]!.encounters[0]).toEqual({ monsterId: "goblin", count: 4 });
    expect(book.npcs[0]!.wants).toBeUndefined();
    expect(book.chapters[0]!.scenes[0]!.layout?.features).toEqual(["campfire"]);
  });

  it("reads scenes and their maps from a chapter's sub-headings", () => {
    const text = [
      "## The Flooded Crypt",
      "Black water stands knee deep between the tombs. A cracked altar rises at the far end, lit by a single guttering candle in the dark.",
      "",
      "## Market Square",
      "Stalls crowd the town square around an old stone well, and merchants shout over each other in the bright noon sun.",
    ].join("\n");
    const scenes = scenesFromText("Chapter 2", text, "");
    expect(scenes.map((s) => s.title)).toEqual(["The Flooded Crypt", "Market Square"]);
    expect(scenes[0]).toMatchObject({ map: "dungeon" });
    expect(scenes[0]!.layout?.features).toContain("altar");
    expect(scenes[0]!.layout?.water).toBe("lots");
    expect(scenes[1]).toMatchObject({ map: "town" });
    expect(scenes[1]!.layout?.features).toContain("well");
  });
});
