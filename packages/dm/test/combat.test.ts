import { describe, expect, it } from "vitest";
import { deriveSheet, seededRng, type Character, type CharacterSheet } from "@dnd/rules-engine";
import { defaultRuleset } from "@dnd/content";
import {
  GameTable,
  MemoryStore,
  MockDm,
  NotAllowed,
  boardPositions,
  castable,
  feetBetween,
  foldEvents,
  heroReach,
  mapOf,
  nearestFoe,
  parseHeroAction,
  planAttack,
  attacksOf,
  resolveHeroAction,
  spellMode,
  tacticalTip,
  type HeroAction,
} from "../src/index.js";

const { ruleset, campaigns } = defaultRuleset();
const make = (id: string, classId: string, over: Partial<Character> = {}): CharacterSheet =>
  deriveSheet(
    {
      id,
      name: id[0]!.toUpperCase() + id.slice(1),
      level: 3,
      raceId: "human",
      classId,
      backgroundId: "acolyte",
      abilityMethod: "standard",
      baseScores: { str: 15, dex: 13, con: 14, int: 14, wis: 14, cha: 10 },
      chosenSkills: [],
      equipment: [
        { item: "longsword", qty: 1, equipped: true },
        { item: "potion-of-healing", qty: 1 },
      ],
      gold: 0,
      ...over,
    },
    ruleset,
  );
const fighter = make("bran", "fighter");
const wizard = make("ilyra", "wizard");
const cleric = make("sela", "cleric");

async function table(sheets: CharacterSheet[], seed = 5, bookId?: string) {
  const t = new GameTable({
    id: "t",
    rules: ruleset,
    provider: new MockDm(),
    store: new MemoryStore(),
    sheets: () => sheets,
    rng: seededRng(seed),
    ...(bookId ? { book: () => campaigns[bookId] } : {}),
  });
  await t.append([
    { type: "campaign.created", actor: "system", name: "T", seed },
    ...sheets.map((s) => ({
      type: "party.joined" as const,
      actor: "system",
      characterId: s.character.id,
      name: s.character.name,
      maxHp: s.maxHp,
      ac: s.armorClass.value,
      level: s.level,
    })),
  ]);
  await t.runDm();
  return t;
}
/** Puts goblins right in front of the party, heroes first in the order. */
async function brawl(sheets: CharacterSheet[], foes = 2, monsterId = "goblin", seed = 5) {
  const t = await table(sheets, seed);
  const m = ruleset.monsters[monsterId]!;
  const map = mapOf(t.state)!;
  const pos = boardPositions(map, t.state);
  const reach = heroReach(t.state, sheets[0]!.character.id, 30)!;
  const near = [...reach.stops]
    .map((k) => k.split(",").map(Number))
    .map(([x, y]) => ({ x: x!, y: y! }))
    .filter((p) => sheets.every((s) => feetBetween(p, pos[s.character.id]!) >= 10))
    .sort(
      (a, b) =>
        feetBetween(a, pos[sheets[0]!.character.id]!) -
        feetBetween(b, pos[sheets[0]!.character.id]!),
    );
  for (let i = 1; i <= foes; i++)
    await t.append([
      {
        type: "monster.spawned",
        actor: "dm",
        instanceId: `${monsterId}-${i}`,
        monsterId,
        name: `${m.name} ${i}`,
        maxHp: 7,
        ac: m.ac,
      },
      { type: "token.moved", actor: "dm", tokenId: `${monsterId}-${i}`, ...near[i - 1]! },
    ]);
  await t.append([
    {
      type: "combat.started",
      actor: "dm",
      order: [
        ...sheets.map((s, i) => ({ id: s.character.id, initiative: 30 - i })),
        ...Array.from({ length: foes }, (_, i) => ({ id: `${monsterId}-${i + 1}`, initiative: 5 })),
      ],
    },
  ]);
  return t;
}

describe("a hero's turn", () => {
  it("walks up to the foe and strikes in one go", async () => {
    const t = await brawl([fighter]);
    await t.act("bran", { type: "attack", targetId: "goblin-1" }, [15, 3]);
    expect(t.state.monsters["goblin-1"]!.hp.current).toBeLessThan(7);
    expect(t.state.combat!.budget).toMatchObject({ action: true });
    expect(t.state.combat!.budget!.moved).toBeGreaterThan(0);
    expect(foldEvents(t.events, "t")).toEqual(t.state);
  });

  it("allows one action a turn, and says so", async () => {
    const t = await brawl([fighter]);
    await t.act("bran", { type: "dodge" });
    await expect(t.act("bran", { type: "attack", targetId: "goblin-1" })).rejects.toThrow(
      /used your action/,
    );
    await t.act("bran", { type: "action-surge" });
    await t.act("bran", { type: "attack", targetId: "goblin-1" }, [15, 3]);
    await expect(t.act("bran", { type: "action-surge" })).rejects.toThrow(/until you rest/);
  });

  it("limits walking to the hero's speed, and Dash adds to it", async () => {
    const t = await brawl([fighter]);
    const far = heroReach(t.state, "bran", 60)!;
    const [k] = [...far.stops].filter((c) => (far.reach.cost.get(c) ?? 0) > 30);
    const [x, y] = k!.split(",").map(Number);
    await expect(t.move("bran", x!, y!)).rejects.toThrow(NotAllowed);
    await t.act("bran", { type: "dash" });
    await t.move("bran", x!, y!);
    expect(t.state.positions["bran"]).toEqual({ x, y });
  });

  it("spends slots, burns every foe in a burst and never the party", async () => {
    const big = make("ilyra", "wizard", { level: 5 });
    const t = await brawl([big, fighter], 2);
    const hp = t.state.party["bran"]!.hp.current;
    await t.act(
      "ilyra",
      { type: "cast", spellId: "fireball", targetId: "goblin-1" },
      Array(8).fill(6),
    );
    expect(Object.keys(t.state.monsters)).toHaveLength(0);
    expect(t.state.combat).toBeNull();
    expect(t.state.party["bran"]!.hp.current).toBe(hp);
    expect(t.state.party["ilyra"]!.slotsUsed?.[2]).toBe(1);
    // The DM closes the fight, and everyone has earned something.
    expect(t.state.party["ilyra"]!.xp).toBeGreaterThan(0);
    expect(t.state.story.at(-1)!.text).toMatch(/quiet comes back/);
  });

  it("gets a fallen friend up, by spell, potion or a hand", async () => {
    for (const action of [
      { type: "help", targetId: "bran" },
      { type: "item", item: "potion-of-healing", targetId: "bran" },
      { type: "cast", spellId: "cure-wounds", targetId: "bran" },
    ] as HeroAction[]) {
      const t = await brawl([cleric, fighter]);
      await t.append([{ type: "damage.applied", actor: "dm", targetId: "bran", amount: 28 }]);
      expect(t.state.party["bran"]!.hp.current).toBe(0);
      await t.act("sela", action, [4, 4, 4]);
      expect(t.state.party["bran"]!.hp.current).toBeGreaterThan(0);
      expect(t.state.party["bran"]!.conditions).not.toContain("unconscious");
    }
  });

  it("rolls the same dice on the phone and on the host", async () => {
    const t = await brawl([wizard]);
    const spells = castable(wizard, ruleset);
    expect(spells.length).toBeGreaterThan(3);
    const faces: number[] = [];
    const rng = seededRng(9);
    const input = { state: t.state, sheets: [wizard], rules: ruleset };
    const action: HeroAction = { type: "cast", spellId: "fire-bolt", targetId: "goblin-1" };
    const local = resolveHeroAction(input, "ilyra", action, (sides) => {
      const f = Math.floor(rng() * sides) + 1;
      faces.push(f);
      return f;
    });
    await t.act("ilyra", action, faces);
    const mine = (list: { type: string; actor: string }[]) =>
      list
        .filter((e) => e.type === "roll" && e.actor === "ilyra")
        .map((e) => (e as never as { result: unknown }).result);
    expect(mine(t.events)).toEqual(mine(local));
  });

  it("understands plain speech, and leaves inventions to the DM", async () => {
    const t = await brawl([fighter, wizard]);
    const input = { state: t.state, sheets: [fighter, wizard], rules: ruleset };
    const p = (text: string, id = "bran") => parseHeroAction(text, input, id);
    expect(p("I attack goblin 2 with my longsword")).toMatchObject({
      type: "attack",
      targetId: "goblin-2",
    });
    expect(p("cast fire bolt at the goblin", "ilyra")).toMatchObject({
      type: "cast",
      spellId: "fire-bolt",
    });
    expect(p("end my turn")).toEqual({ type: "end-turn" });
    expect(p("I drink my potion")).toMatchObject({ type: "item" });
    expect(p("I kick the table over to block the door")).toBeNull();
  });

  it("always has a tip for whoever is up", async () => {
    const t = await brawl([fighter]);
    const tip = () => tacticalTip({ state: t.state, sheets: [fighter], rules: ruleset }, "bran");
    expect(tip()).toMatch(/% to hit with your longsword/);
    await t.act("bran", { type: "dodge" });
    expect(tip()).toMatch(/action is spent/);
  });
});

describe("the foes", () => {
  it("walk to the heroes and strike, then hand the turn back", async () => {
    const t = await brawl([fighter], 2);
    await t.act("bran", { type: "end-turn" });
    const map = mapOf(t.state)!;
    const pos = boardPositions(map, t.state);
    expect(t.state.combat!.round).toBe(2);
    expect(t.state.combat!.order[t.state.combat!.turn]!.id).toBe("bran");
    expect(feetBetween(pos["goblin-1"]!, pos["bran"]!)).toBe(5);
    expect(
      t.events.filter((e) => e.type === "roll" && e.actor.startsWith("goblin")).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("strike at a back that is turned, unless the hero disengages", async () => {
    for (const careful of [false, true]) {
      const t = await brawl([fighter], 1);
      await t.act("bran", { type: "attack", targetId: "goblin-1" }, [2]);
      await t.act("bran", { type: "end-turn" });
      if (careful) await t.act("bran", { type: "disengage" });
      const pos = boardPositions(mapOf(t.state)!, t.state);
      const r = heroReach(t.state, "bran", 30)!;
      const away = [...r.stops]
        .map((k) => k.split(",").map(Number))
        .find(([x, y]) => feetBetween({ x: x!, y: y! }, pos["goblin-1"]!) > 5)!;
      const before = t.events.length;
      await t.move("bran", away[0]!, away[1]!);
      const swung = t.events.slice(before).some((e) => e.type === "roll" && e.actor === "goblin-1");
      expect(swung).toBe(!careful);
    }
  });
});

describe("a natural 20 on a death save", () => {
  it("wakes the hero once and gives them their turn", async () => {
    const t = await brawl([fighter], 1);
    const id = fighter.character.id;
    const other = wizard.character.id;
    await t.append([
      {
        type: "party.joined",
        actor: "system",
        characterId: other,
        name: "Ilyra",
        maxHp: 20,
        ac: 12,
        level: 3,
      },
      { type: "damage.applied", actor: "dm", targetId: id, amount: 28, damageType: "slashing" },
    ] as never);
    expect(t.state.party[id]!.hp.current).toBe(0);
    await t.append([{ type: "death-save", actor: id, targetId: id, natural: 20 }] as never);
    await t.runDm();
    const woke = t.events.filter((e) => e.type === "narration" && /gasps awake/.test(e.text));
    expect(woke).toHaveLength(1);
    expect(t.state.combat!.order[t.state.combat!.turn]!.id).toBe(id);
  });
});

/** Plays a hero the way a new player would: follow the tip, mostly. */
async function bot(t: GameTable, sheets: CharacterSheet[], steps: number) {
  for (let i = 0; i < steps; i++) {
    const s = t.state;
    const [req, p] = Object.entries(s.pendingChecks)[0] ?? [];
    if (req) {
      await t.rollPending(
        req,
        sheets.find((x) => x.character.id === p!.characterId)!,
      );
      continue;
    }
    if (s.combat) {
      const id = s.combat.order[s.combat.turn]!.id;
      const sheet = sheets.find((x) => x.character.id === id)!;
      expect(sheet, `stuck on ${id}`).toBeDefined();
      const foe = nearestFoe(s, id)!;
      const can = attacksOf(sheet).some((w) => planAttack(s, id, foe.id, w, sheet.speed).ok);
      if (s.combat.budget?.action) await t.act(id, { type: "end-turn" });
      else await t.act(id, can ? { type: "attack", targetId: foe.id } : { type: "dash" });
      continue;
    }
    const last = [...t.events]
      .reverse()
      .find((e) => e.type === "narration" && e.suggestions?.length);
    const ideas = last?.type === "narration" ? last.suggestions! : [];
    if (!ideas.length) return true;
    await t.say(sheets[i % sheets.length]!.character.id, ideas[0]!);
    // The last button really does close the story
    if (/tale to its end/.test(ideas[0]!))
      return Object.values(t.state.quests).some((q) => q.status === "completed");
  }
  return false;
}

describe("the odds a player sees", () => {
  it("count a foe breathing down a caster's neck", async () => {
    const t = await brawl([wizard], 1);
    const id = wizard.character.id;
    const bolt = { range: "120 feet" };
    const map = mapOf(t.state)!;
    expect(spellMode(t.state, id, "goblin-1", bolt)).toBe("normal");
    const me = boardPositions(map, t.state)[id]!;
    const beside = [...heroReach(t.state, id, 30)!.stops]
      .map((k) => k.split(",").map(Number))
      .map(([x, y]) => ({ x: x!, y: y! }))
      .find((p) => feetBetween(p, me) === 5)!;
    await t.append([{ type: "token.moved", actor: "dm", tokenId: "goblin-1", ...beside }]);
    expect(spellMode(t.state, id, "goblin-1", bolt)).toBe("disadvantage");
  });
});

describe("a whole adventure", () => {
  it("can be played to its end by following the DM's suggestions", async () => {
    let finished = 0;
    for (const seed of [1, 2, 3]) {
      const sheets = [fighter, wizard];
      const t = await table(sheets, seed);
      if (await bot(t, sheets, 260)) finished++;
      expect(foldEvents(t.events, "t")).toEqual(t.state);
      expect(t.lastRejected).toEqual([]);
    }
    expect(finished).toBe(3);
  });

  it.each(Object.keys(campaigns))("plays through %s", async (id) => {
    const sheets = [fighter, wizard, cleric];
    const t = await table(sheets, 4, id);
    expect(await bot(t, sheets, 900)).toBe(true);
    expect(t.state.chapter).toBe(campaigns[id]!.chapters.length - 1);
  });
});
