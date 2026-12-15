import { describe, expect, it } from "vitest";
import { deriveSheet, seededRng, type Character } from "@dnd/rules-engine";
import { defaultRuleset } from "@dnd/content";
import {
  GameTable,
  MemoryStore,
  MockDm,
  applyDmTurn,
  buildDmInput,
  dmTurnSchema,
  foldEvents,
  renderDmInput,
  type DmTurn,
} from "../src/index.js";

const { ruleset } = defaultRuleset();
const hero: Character = {
  id: "pc-1",
  name: "Brannoc",
  level: 1,
  raceId: "hill-dwarf",
  classId: "fighter",
  backgroundId: "acolyte",
  abilityMethod: "standard",
  baseScores: { str: 15, dex: 10, con: 14, int: 8, wis: 13, cha: 12 },
  chosenSkills: ["athletics", "perception"],
  equipment: [
    { item: "chain-mail", qty: 1, equipped: true },
    { item: "longsword", qty: 1, equipped: true },
  ],
  gold: 15,
};
const sheet = deriveSheet(hero, ruleset);

async function newTable(seed = 7) {
  const table = new GameTable({
    id: "t1",
    rules: ruleset,
    provider: new MockDm(),
    store: new MemoryStore(),
    sheets: () => [sheet],
    rng: seededRng(seed),
  });
  await table.load();
  await table.append([
    { type: "campaign.created", actor: "system", name: "Test", seed },
    {
      type: "party.joined",
      actor: "system",
      characterId: hero.id,
      name: hero.name,
      maxHp: sheet.maxHp,
      ac: sheet.armorClass.value,
      level: 1,
    },
  ]);
  return table;
}

describe("applyDmTurn", () => {
  it("rejects actions that name unknown heroes, monsters or conditions", async () => {
    const t = await newTable();
    const input = buildDmInput(t.state, t.events, [sheet], ruleset);
    const turn: DmTurn = {
      narration: "Hello.",
      speaker: "Narrator",
      mood: "calm",
      suggestions: [],
      actions: [
        { type: "spawn_monsters", monsterId: "tarrasque-not-here", count: 1 },
        {
          type: "request_check",
          characterId: "nobody",
          kind: "check",
          ability: "wis",
          skill: "perception",
          dc: 10,
          label: "x",
          mode: "normal",
        },
        { type: "condition", targetId: "pc-1", condition: "sparkly", op: "add" },
        { type: "spawn_monsters", monsterId: "goblin", count: 2 },
      ],
    };
    const out = applyDmTurn(turn, input, ruleset, seededRng(1));
    expect(out.rejected.map((r) => r.reason)).toEqual([
      "unknown monster",
      "unknown hero",
      "unknown condition",
    ]);
    expect(
      out.events
        .filter((e) => e.type === "monster.spawned")
        .map((e) => (e as { instanceId: string }).instanceId),
    ).toEqual(["goblin-1", "goblin-2"]);
    expect(dmTurnSchema.safeParse(turn).success).toBe(true);
  });

  it("resolves monster attacks with real dice against the target's AC", async () => {
    const t = await newTable();
    await t.append([
      {
        type: "monster.spawned",
        actor: "dm",
        instanceId: "goblin-1",
        monsterId: "goblin",
        name: "Goblin 1",
        maxHp: 7,
        ac: 15,
      },
    ]);
    const input = buildDmInput(t.state, t.events, [sheet], ruleset);
    const out = applyDmTurn(
      {
        narration: "",
        speaker: "Narrator",
        mood: "combat",
        suggestions: [],
        actions: [
          { type: "monster_attack", instanceId: "goblin-1", action: "Scimitar", targetId: "pc-1" },
        ],
      },
      input,
      ruleset,
      seededRng(3),
    );
    const atk = out.events[0]!;
    expect(atk.type).toBe("roll");
    if (atk.type === "roll" && atk.result.kind === "d20") {
      expect(atk.result.dc).toBe(sheet.armorClass.value);
      expect(out.events.some((e) => e.type === "damage.applied")).toBe(atk.result.success === true);
    }
  });
});

describe("GameTable with the scripted DM", () => {
  it("opens, asks for a check, and resumes when the roll lands", async () => {
    const t = await newTable();
    await t.runDm();
    expect(t.state.scene?.title).toBe("The Tallow Mill");
    expect(t.state.quests["millers-daughter"]?.status).toBe("active");

    await t.say("pc-1", "I search the room for clues");
    const pending = Object.keys(t.state.pendingChecks);
    expect(pending).toHaveLength(1);
    await t.rollPending(pending[0]!, sheet, () => 20);
    expect(Object.keys(t.state.pendingChecks)).toHaveLength(0);
    expect(t.state.party["pc-1"]!.xp).toBe(25);
    expect(renderDmInput(buildDmInput(t.state, t.events, [sheet], ruleset))).toContain("Brannoc");
  });

  it("plays a whole fight to the end", async () => {
    const t = await newTable(11);
    await t.runDm();
    await t.say("pc-1", "I draw my sword and attack");
    expect(t.state.combat).not.toBeNull();
    for (let i = 0; i < 60 && t.state.combat; i++) {
      const pending = Object.keys(t.state.pendingChecks);
      if (pending.length) await t.rollPending(pending[0]!, sheet, () => 20);
      else await t.say("pc-1", "I attack");
      if (t.state.party["pc-1"]!.hp.current <= 0) break;
    }
    const pc = t.state.party["pc-1"]!;
    if (pc.hp.current > 0) {
      expect(t.state.combat).toBeNull();
      expect(Object.keys(t.state.monsters)).toHaveLength(0);
      expect(pc.xp).toBeGreaterThanOrEqual(100);
    }
    // Replaying the log gives the same state.
    expect(foldEvents(t.events, "t1")).toEqual(t.state);
  });

  it("undo removes an event from the folded state", async () => {
    const t = await newTable();
    const [gold] = await t.append([
      { type: "gold.changed", actor: "dm", characterId: "pc-1", amount: 50 },
    ]);
    expect(t.state.party["pc-1"]!.gold).toBe(50);
    await t.undo(gold!.id);
    expect(t.state.party["pc-1"]!.gold).toBe(0);
  });
});
