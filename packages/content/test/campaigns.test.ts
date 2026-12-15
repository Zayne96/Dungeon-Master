import { describe, expect, it } from "vitest";
import { defaultRuleset, campaignBookSchema } from "../src/index.js";

describe("adventure books", () => {
  const built = defaultRuleset();
  const rules = { campaigns: built.campaigns, monsters: built.ruleset.monsters };

  it("ships the open adventures with credit and licence", () => {
    for (const id of ["aid-the-elderly", "science-of-frost"]) {
      const book = rules.campaigns[id];
      expect(book, id).toBeDefined();
      expect(book!.license).toBe("CC BY-SA 4.0");
      expect(book!.credit).toMatch(/CC BY-SA 4\.0/);
      expect(book!.personal).toBe(false);
      expect(book!.chapters.length).toBeGreaterThan(2);
    }
  });

  it("only sends foes the bestiary knows", () => {
    for (const book of Object.values(rules.campaigns))
      for (const ch of book.chapters)
        for (const scene of ch.scenes)
          for (const e of scene.encounters)
            expect(rules.monsters[e.monsterId], e.monsterId).toBeDefined();
  });

  it("rejects a book with no chapters", () => {
    expect(
      campaignBookSchema.safeParse({ id: "x", title: "X", summary: "", chapters: [] }).success,
    ).toBe(false);
  });
});
