import { describe, expect, it } from "vitest";
import { bookFromHeadings, isFrontMatter } from "../src/book-text.js";

const story =
  "The river has swallowed the chapel at Marrow Ford, and every night a bell tolls beneath the water. The reeve begs the heroes to go down and silence it before the village loses its nerve.";

// Text as it comes out of a typical adventure PDF: credits, legal, contents, then the story.
const pdf = [
  "THE DROWNED CHAPEL",
  "",
  "Written by A. Writer. Editing: B. Editor. Cover art by C. Artist. Cartography by D. Mapper. Layout and graphic design: E. Designer. Playtesters: F, G and H. Special thanks to everyone.",
  "",
  "Copyright 2025 Small Press. All rights reserved. Dungeons & Dragons is a trademark of Wizards of the Coast. Released under the Open Game License version 1.0a.",
  "",
  "Contents",
  "Introduction ........ 2",
  "Chapter 1: Marrow Ford ........ 4",
  "Chapter 2: Beneath the Chapel ........ 9",
  "",
  "Chapter 1: Marrow Ford",
  "",
  story,
  "",
  "Chapter 2: Beneath the Chapel",
  "",
  "Black water stands knee deep between the tombs. A cracked altar rises at the far end, and skeletons wait in the dark beneath the drowned nave of the chapel.",
  "",
  "Credits",
  "",
  "Written by A. Writer. Art by C. Artist. Edited by B. Editor. Layout by E. Designer.",
].join("\n");

describe("reading a book without Claude", () => {
  it("spots credits, legal text and contents", () => {
    expect(isFrontMatter("Written by A. Writer. Editing: B. Editor. Cover art by C. Artist.")).toBe(
      true,
    );
    expect(isFrontMatter("Anything", "Table of Contents")).toBe(true);
    expect(isFrontMatter(story)).toBe(false);
  });

  it("starts at the adventure, not the credits", () => {
    const book = bookFromHeadings("The Drowned Chapel", pdf);
    expect(book.chapters.map((c) => c.title)).toEqual([
      "Chapter 1: Marrow Ford",
      "Chapter 2: Beneath the Chapel",
    ]);
    expect(book.chapters[1]!.text).not.toMatch(/Written by|Credits/);
    expect(book.summary).not.toMatch(/written by|copyright/i);
    expect(book.chapters[0]!.scenes[0]!.description).toMatch(/river has swallowed/);
    expect(JSON.stringify(book.chapters.map((c) => c.scenes))).not.toMatch(/Written by/);
  });
});
