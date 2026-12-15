import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BUILT_IN_PACKS, defaultRuleset, parsePack, buildRuleset, srdPack } from "../src/index.js";

describe("built-in packs", () => {
  it("validate and merge without errors or dangling item refs", () => {
    const { ruleset, issues } = defaultRuleset();
    expect(issues).toEqual([]);
    expect(Object.keys(ruleset.races)).toHaveLength(9);
    expect(Object.keys(ruleset.classes)).toHaveLength(12);
    expect(Object.keys(ruleset.backgrounds).length).toBeGreaterThanOrEqual(6);
    expect(ruleset.items["longsword"]).toMatchObject({
      type: "weapon",
      damage: "1d8",
      source: { pack: "srd-5.1" },
    });
  });
  it("SRD pack carries the CC-BY attribution", () => {
    expect(BUILT_IN_PACKS[0]!.attribution).toMatch(/Creative Commons Attribution 4\.0/);
  });
  it("every class has two saves and at least one kit", () => {
    for (const c of Object.values(defaultRuleset().ruleset.classes)) {
      expect(c.savingThrows).toHaveLength(2);
      expect(c.equipmentKits.length).toBeGreaterThan(0);
    }
  });
});

describe("importing packs", () => {
  it("accepts the example homebrew pack", () => {
    const path = fileURLToPath(
      new URL("../../../examples/content-packs/example-homebrew.json", import.meta.url),
    );
    const r = parsePack(JSON.parse(readFileSync(path, "utf8")));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const { ruleset, issues } = defaultRuleset([r.pack]);
      expect(issues).toEqual([]);
      expect(ruleset.backgrounds["ferry-keeper"]?.source.pack).toBe("my-homebrew");
    }
  });
  it("rejects malformed packs with readable messages", () => {
    const r = parsePack({ format: "dnd-digital-pack", formatVersion: 1, id: "Bad Id", name: "" });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.message).join("\n")).toMatch(/id/);
  });
  it("rejects bad skills and dice", () => {
    const r = parsePack({
      format: "dnd-digital-pack",
      formatVersion: 1,
      id: "x",
      name: "X",
      items: [
        {
          id: "bad",
          name: "Bad",
          type: "weapon",
          category: "simple",
          range: "melee",
          damage: "lots",
          damageType: "fire",
          properties: [],
        },
      ],
    });
    expect(r.ok).toBe(false);
  });
  it("rejects duplicate ids within a pack", () => {
    const bg = srdPack.backgrounds![0]!;
    const r = parsePack({
      format: "dnd-digital-pack",
      formatVersion: 1,
      id: "dup",
      name: "Dup",
      backgrounds: [bg, bg],
    });
    expect(r.ok).toBe(false);
  });
  it("later packs override earlier ones and report it", () => {
    const override = parsePack({
      format: "dnd-digital-pack",
      formatVersion: 1,
      id: "mine",
      name: "Mine",
      items: [
        {
          id: "longsword",
          name: "Heirloom Longsword",
          type: "weapon",
          category: "martial",
          range: "melee",
          damage: "1d8",
          damageType: "slashing",
          properties: ["versatile"],
          versatileDamage: "1d10",
        },
      ],
    });
    if (!override.ok) throw new Error("override invalid");
    const { ruleset, issues } = buildRuleset([...BUILT_IN_PACKS, override.pack]);
    expect(ruleset.items["longsword"]?.name).toBe("Heirloom Longsword");
    expect(issues).toEqual([
      expect.objectContaining({
        severity: "warning",
        message: expect.stringMatching(/overrides srd-5.1/),
      }),
    ]);
  });
});
