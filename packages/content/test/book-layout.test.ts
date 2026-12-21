import { describe, expect, it } from "vitest";
import { bookFromHeadings } from "../src/book-text.js";
import { structureBook, type LayoutLine, type LayoutPage } from "../src/book-layout.js";

// An original test adventure, laid out the way a scanned book's pages come back:
// running footers, headings in capitals, boxed read-aloud text, NPC entries and keyed areas.
const body = (text: string, extra: Partial<LayoutLine> = {}): LayoutLine[] =>
  text.split("\n").map((t, i) => ({ text: t, size: 30, para: i === 0, ...extra }));
const heading = (text: string, size = 44): LayoutLine => ({ text, size, para: true });
const footer = (n: number, title: string): LayoutLine => ({
  text: `CHAPTER ${n} | ${title}`,
  size: 22,
  para: true,
});

const pages: LayoutPage[] = [
  {
    page: 1,
    lines: [
      heading("THE DROWNED CHAPEL", 80),
      ...body(
        "Written by A. Writer. Editing by B. Editor.\nCover art by C. Artist. Cartography by D. Mapper. All rights reserved.",
      ),
    ],
  },
  {
    page: 2,
    lines: [
      heading("MARROW FORD"),
      ...body(
        "The village of Marrow Ford sits where the river bends. Every night a bell tolls\nbeneath the water, and the villagers are losing their nerve.",
      ),
      heading("REEVE HOLLIN", 30),
      ...body(
        "NG female human commoner\nThe reeve is practical and tired. She hides that her brother rang the bell first.",
      ),
      footer(1, "THE BELL BELOW"),
    ],
  },
  {
    page: 3,
    lines: [
      heading("THE REEVE'S PLEA"),
      ...body("When the characters arrive at the reeve's house, read:"),
      ...body(
        'A tired woman opens the door before you knock. "You came," she says. "Please, the bell\nwon\'t stop, and my children can\'t sleep."',
        { boxed: true },
      ),
      ...body(
        "Reeve Hollin offers 50 gp to any party that silences the bell. A DC 12 Wisdom\n(Insight) check reveals that she is hiding something.",
      ),
      footer(1, "THE BELL BELOW"),
    ],
  },
  {
    page: 4,
    lines: [
      heading("C1. NAVE"),
      ...body(
        "Black water stands knee deep between the pews. A cracked altar rises at\nthe far end of the drowned nave.",
        { boxed: true },
      ),
      ...body(
        "Four skeletons wait under the water and attack anyone who wades past the\nthird pew. The characters can spot them with a DC 14 Wisdom (Perception) check.",
      ),
      footer(2, "BENEATH THE CHAPEL"),
    ],
  },
  {
    page: 5,
    lines: [
      heading("C2. BELFRY"),
      ...body(
        "The bell hangs from a rotten beam. Silencing it ends the adventure, and Reeve\nHollin pays the reward she promised.",
      ),
      footer(2, "BENEATH THE CHAPEL"),
    ],
  },
  {
    page: 6,
    lines: [
      heading("C3. CRYPT"),
      ...body(
        "Old tombs line the walls of this cold crypt. Brother Aldo (LE male human\npriest) hides here among the coffins, muttering prayers to the drowned god.",
      ),
      footer(2, "BENEATH THE CHAPEL"),
    ],
  },
];

describe("structureBook", () => {
  const book = structureBook("The Drowned Chapel", pages);

  it("finds chapters by their running footers and leaves the credits out", () => {
    expect(book.chapters.map((c) => c.title)).toEqual([
      "Chapter 1: The Bell Below",
      "Chapter 2: Beneath the Chapel",
    ]);
    expect(JSON.stringify(book)).not.toMatch(/Cover art|CHAPTER 1 \|/);
  });

  it("makes scenes from headings and keyed areas", () => {
    expect(book.chapters[1]!.scenes.map((s) => s.title)).toEqual([
      "C1. Nave",
      "C2. Belfry",
      "C3. Crypt",
    ]);
  });

  it("keeps read-aloud text apart from the DM's notes", () => {
    const plea = book.chapters[0]!.scenes.find((s) => s.title === "The Reeve's Plea")!;
    expect(plea.readAloud).toHaveLength(1);
    expect(plea.readAloud[0]).toMatch(/^A tired woman opens the door/);
    expect(plea.readAloud[0]).toMatch(/my children can't sleep/);
    expect(plea.description).toMatch(/DC 12 Wisdom/);
    expect(plea.description).not.toMatch(/tired woman/);
    const nave = book.chapters[1]!.scenes[0]!;
    expect(nave.readAloud[0]).toMatch(/Black water stands knee deep/);
    expect(nave.description).not.toMatch(/Black water/);
  });

  it("finds the people and the fights", () => {
    const reeve = book.npcs.find((n) => n.name === "Reeve Hollin");
    expect(reeve?.role).toBe("female human commoner");
    expect(reeve?.description).toMatch(/practical and tired/);
    expect(book.npcs.find((n) => n.name === "Brother Aldo")?.role).toBe("male human priest");
    expect(book.chapters[1]!.scenes[0]!.encounters).toEqual([
      { monsterId: "skeleton", count: 4, note: "skeleton" },
    ]);
    expect(book.chapters[1]!.scenes[2]!.npcs).toContain("Brother Aldo");
  });

  it("gives each scene a map", () => {
    expect(book.chapters[1]!.scenes[0]!.map).not.toBe("none");
  });
});

describe("bookFromHeadings read-aloud", () => {
  it("treats Markdown quotes as read-aloud text", () => {
    const book = bookFromHeadings(
      "Test",
      [
        "# Test",
        "## Chapter 1: The Gate",
        "### The Gate",
        "> Rain hammers the iron gate. Beyond it, lanterns sway in an empty courtyard.",
        "",
        "Two goblins hide in the gatehouse and attack anyone who opens the gate without the password.",
        "## Chapter 2: The Keep",
        "### The Hall",
        "The hall is empty but for a long table set for a feast nobody has eaten.",
      ].join("\n"),
    );
    const gate = book.chapters[0]!.scenes[0]!;
    expect(gate.readAloud).toEqual([
      "Rain hammers the iron gate. Beyond it, lanterns sway in an empty courtyard.",
    ]);
    expect(gate.description).toMatch(/Two goblins/);
    expect(gate.encounters[0]).toMatchObject({ monsterId: "goblin", count: 2 });
  });
});
