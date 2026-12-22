import { afterEach, describe, expect, it, vi } from "vitest";
import { deriveSheet, seededRng, type Character, type GameEvent } from "@dnd/rules-engine";
import { READY_HEROES, defaultRuleset } from "@dnd/content";
import {
  GameTable,
  LEAVE_WAIT,
  MemoryStore,
  MockDm,
  leavesPlace,
  partyMoveSchema,
  waitingOn,
  type NewEvent,
} from "../src/index.js";

const { ruleset } = defaultRuleset();
const hero = (id: string): Character => READY_HEROES.find((r) => r.character.id === id)!.character;
const [MAREN, ILYRA, PIP] = ["ready-maren", "ready-ilyra", "ready-pip"] as const;

async function table(
  ids: string[],
  opts: { gather?: boolean; seed?: number; reactionWait?: number } = {},
) {
  const sheets = ids.map((id) => deriveSheet(hero(id), ruleset));
  const t = new GameTable({
    id: "t",
    rules: ruleset,
    provider: new MockDm(),
    store: new MemoryStore(),
    sheets: () => sheets,
    rng: seededRng(opts.seed ?? 3),
    ...(opts.reactionWait ? { reactionWait: opts.reactionWait } : {}),
  });
  await t.append([
    {
      type: "campaign.created",
      actor: "system",
      name: "T",
      seed: 1,
      ...(opts.gather ? { gather: true } : {}),
    },
    ...sheets.map((s): NewEvent => ({
      type: "party.joined",
      actor: "system",
      characterId: s.character.id,
      name: s.character.name,
      maxHp: s.maxHp,
      ac: s.armorClass.value,
      level: s.level,
      passivePerception: s.passivePerception,
    })),
  ]);
  return t;
}
const types = (t: GameTable) => t.events.map((e) => e.type);
const words = (t: GameTable) =>
  t.events.flatMap((e) => (e.type === "narration" ? [e.text] : [])).join("\n");

afterEach(() => vi.useRealTimers());

describe("gathering", () => {
  it("opens the story only when everyone seated is ready", async () => {
    const t = await table([MAREN, ILYRA], { gather: true });
    await t.runDm();
    expect(t.state.scene).toBeNull();
    expect(waitingOn(t.state)).toMatchObject({ kind: "gather", heroIds: [MAREN, ILYRA] });
    await t.party({ type: "ready", characterIds: [MAREN], on: true });
    expect(waitingOn(t.state).heroIds).toEqual([ILYRA]);
    expect(t.state.scene).toBeNull();
    await t.party({ type: "ready", characterIds: [ILYRA], on: true });
    expect(t.state.gathering).toBe(false);
    expect(t.state.scene).toBeTruthy();
  });

  it("can change its mind, and begin without the last one", async () => {
    const t = await table([MAREN, ILYRA], { gather: true });
    await t.party({ type: "ready", characterIds: [MAREN], on: true });
    await t.party({ type: "ready", characterIds: [MAREN], on: false });
    await t.party({ type: "ready", characterIds: [ILYRA], on: true });
    expect(t.state.scene).toBeNull();
    await t.party({ type: "begin" });
    expect(t.state.scene).toBeTruthy();
  });

  it("does not begin with nobody seated", async () => {
    const t = await table([], { gather: true });
    await expect(t.party({ type: "begin" })).rejects.toThrow(/seat/);
  });

  it("older games, saved without a gathering, just go on", async () => {
    const t = await table([MAREN]);
    await t.runDm();
    expect(t.state.scene).toBeTruthy();
  });
});

describe("moving on together", () => {
  const start = async (ids: string[]) => {
    const t = await table(ids);
    await t.runDm();
    return t;
  };
  const way = (t: GameTable) => t.state.scene!.points!.find((p) => p.kind === "way")!;

  it("asks the others first, and leaves when they agree", async () => {
    const t = await start([MAREN, ILYRA]);
    const from = t.state.scene!.title;
    await t.say(MAREN, "We head on.", "text", way(t).id);
    expect(t.state.scene!.title).toBe(from);
    expect(waitingOn(t.state)).toMatchObject({ kind: "vote", heroIds: [ILYRA] });
    await t.party({ type: "agree", characterIds: [ILYRA] });
    expect(t.state.scene!.title).not.toBe(from);
    expect(t.state.departure).toBeNull();
  });

  it("stays when somebody is not done", async () => {
    const t = await start([MAREN, ILYRA]);
    const from = t.state.scene!.title;
    await t.say(MAREN, `Head on to ${way(t).label}`);
    await t.party({ type: "stay", characterId: ILYRA });
    expect(t.state.departure).toBeNull();
    expect(t.state.scene!.title).toBe(from);
    expect(words(t)).toMatch(/Ilyra Vane is not done here/);
  });

  it("leaves without an answer only after a fair wait", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = await start([MAREN, ILYRA]);
    const from = t.state.scene!.title;
    await t.say(MAREN, "We head on.", "text", way(t).id);
    await expect(t.party({ type: "go" })).rejects.toThrow(/moment/);
    vi.setSystemTime(Date.now() + LEAVE_WAIT + 1);
    await t.party({ type: "go" });
    expect(t.state.scene!.title).not.toBe(from);
  });

  it("asks nobody when one player runs every hero", async () => {
    const t = await start([MAREN, ILYRA]);
    const from = t.state.scene!.title;
    await t.say(MAREN, "We head on.", "text", way(t).id, true, [ILYRA]);
    expect(t.state.scene!.title).not.toBe(from);
    expect(types(t)).not.toContain("departure.proposed");
  });

  it("knows leaving from looking", async () => {
    const t = await start([MAREN]);
    for (const x of [
      "We head on.",
      "Let's go back",
      "press on",
      "Bring the tale to its end",
      "leave",
    ])
      expect(leavesPlace(t.state, x), x).toBe(true);
    for (const x of ["I look around.", "I leave the letter on the table", "I go quietly"])
      expect(leavesPlace(t.state, x), x).toBe(false);
  });
});

describe("rolls with stakes", () => {
  const asked = async (ids: string[]) => {
    const t = await table(ids);
    await t.runDm();
    // Plain sights first, until the DM asks for a roll
    for (let i = 0; i < 6 && !Object.keys(t.state.pendingChecks).length; i++)
      await t.say(ids[0]!, "I look around.");
    return { t, id: Object.keys(t.state.pendingChecks)[0]! };
  };
  const fails = () => 0.0001;
  const sheet = (id: string) => deriveSheet(hero(id), ruleset);

  it("says what is at stake, and a failure costs exactly that", async () => {
    const { t, id } = await asked([MAREN]);
    const stakes = t.state.pendingChecks[id]!.stakes!;
    expect(stakes).toMatch(/^Fail, and/);
    const hp = t.state.party[MAREN]!.hp.current;
    await t.rollPending(id, sheet(MAREN), fails);
    if (/hear/.test(stakes)) expect(t.state.danger).toBe(1);
    else expect(t.state.party[MAREN]!.hp.current).toBeLessThan(hp);
  });

  it("lets one friend help, who then rolls with advantage", async () => {
    const { t, id } = await asked([MAREN, ILYRA]);
    await expect(t.party({ type: "help", requestId: id, characterId: MAREN })).rejects.toThrow();
    await t.party({ type: "help", requestId: id, characterId: ILYRA });
    expect(t.state.pendingChecks[id]).toMatchObject({ mode: "advantage", helpedBy: [ILYRA] });
    await expect(t.party({ type: "help", requestId: id, characterId: ILYRA })).rejects.toThrow(
      /already/,
    );
    await t.rollPending(id, sheet(MAREN), fails);
    const roll = t.events.find((e) => e.type === "roll" && e.answers === id);
    expect(roll).toMatchObject({ helpedBy: [ILYRA] });
  });

  it("makes the next fight harder, once", async () => {
    const strength = async (danger: number) => {
      const t = await table([MAREN, ILYRA]);
      await t.runDm();
      if (danger) await t.append([{ type: "danger.changed", actor: "dm", level: danger }]);
      for (let i = 0; i < 6 && !t.events.some((e) => e.type === "monster.spawned"); i++) {
        const next = t.state.scene!.points!.find((p) => p.kind === "way" && p.sub !== "Go back");
        if (!next) break;
        await t.say(MAREN, "On.", "text", next.id, true, [ILYRA]);
      }
      const foes = Object.values(t.state.monsters);
      expect(foes.length).toBeGreaterThan(0);
      return { t, might: foes.reduce((n, m) => n + (m.might ?? 1), 0) };
    };
    const calm = await strength(0);
    const loud = await strength(3);
    expect(loud.might).toBeGreaterThan(calm.might);
    expect(loud.t.state.danger).toBe(0);
    expect(words(loud.t)).toMatch(/heard you coming/);
  });
});

describe("whispers", () => {
  it("tells one hero something the others can only learn from them", async () => {
    const t = await table([PIP, ILYRA, MAREN]);
    await t.runDm();
    for (let i = 0; i < 5 && !Object.keys(t.state.whispers ?? {}).length; i++) {
      const next = t.state.scene!.points!.find((p) => p.kind === "way" && p.sub !== "Go back");
      if (!next || t.state.combat) break;
      await t.say(PIP, "On.", "text", next.id, true, [ILYRA, MAREN]);
    }
    const [id, w] = Object.entries(t.state.whispers ?? {})[0]!;
    expect(w.secret).toBeTruthy();
    expect(t.state.journal).not.toContain(w.secret);
    await t.say(w.characterId, "I tell the others.", "text", `share:${id}`);
    expect(t.state.whispers![id]!.shared).toBe(true);
    expect(t.state.journal).toContain(w.secret);
  });

  it("keeps a lone hero's secrets out of it", async () => {
    const t = await table([PIP]);
    await t.runDm();
    expect(types(t)).not.toContain("whisper");
  });
});

describe("reactions", () => {
  /** A big foe beside the party, on its turn, that always hits. */
  const attacked = async (ids: string[], hp: number, wait = 9000) => {
    const t = await table(ids, { reactionWait: wait });
    await t.append([
      { type: "scene.set", actor: "dm", title: "Here", description: "" },
      {
        type: "monster.spawned",
        actor: "dm",
        instanceId: "ogre-1",
        monsterId: "ogre",
        name: "Ogre 1",
        maxHp: 59,
        ac: 11,
      },
      {
        type: "damage.applied",
        actor: "dm",
        targetId: ids[0]!,
        amount: t.state.party[ids[0]!]!.hp.max - hp,
      },
      // Only the first hero can be the target: the others are out of sight
      {
        type: "combat.started",
        actor: "dm",
        order: [
          { id: "ogre-1", initiative: 20 },
          ...ids.map((id, i) => ({ id, initiative: 10 - i })),
        ],
      },
      { type: "narration", actor: "dm", speaker: "Narrator", text: "Fight." },
    ]);
    return t;
  };
  const upTo = async (ids: string[], hp: number, kind: string, wait?: number) => {
    // The first seed where the ogre's blow gives somebody that choice
    for (let seed = 1; seed < 60; seed++) {
      const t = await attacked(ids, hp, wait);
      (t as unknown as { rng: () => number }).rng = seededRng(seed);
      await t.runDm();
      if (t.state.reaction?.options.some((o) => o.kind === kind)) return t;
      t.close();
    }
    throw new Error("the ogre never hit");
  };
  const total = (t: GameTable, id: string) => t.state.party[id]!.hp.current;

  it("holds the blow, and a friend can take it", async () => {
    const t = await upTo([ILYRA, MAREN], 6, "guard");
    const held = t.state.reaction!;
    expect(total(t, held.targetId)).toBe(6);
    expect(waitingOn(t.state).kind).toBe("react");
    const before = total(t, MAREN);
    await t.party({
      type: "react",
      requestId: held.requestId,
      characterId: MAREN,
      kind: "guard",
    });
    expect(total(t, ILYRA)).toBe(6);
    expect(total(t, MAREN)).toBe(before - held.amount);
    expect(t.state.reaction).toBeNull();
    // The foe's turn is over, and a hero is up
    expect(waitingOn(t.state)).toMatchObject({ kind: "turn" });
    t.close();
  });

  it("lets a wizard raise a shield for a spell slot", async () => {
    const t = await upTo([ILYRA], 12, "shield");
    const held = t.state.reaction!;
    await t.party({ type: "react", requestId: held.requestId, characterId: ILYRA, kind: "shield" });
    expect(total(t, ILYRA)).toBe(12);
    expect(t.state.party[ILYRA]!.slotsUsed?.[0]).toBe(1);
    expect(t.state.combat!.stances![ILYRA] ?? []).not.toContain("shielded"); // her turn again
    t.close();
  });

  it("lands when everyone lets it, and by itself when nobody answers", async () => {
    const t = await upTo([ILYRA, MAREN], 6, "guard", 30);
    const held: GameEvent = t.events.find((e) => e.type === "reaction.offered")!;
    expect(held).toBeTruthy();
    await vi.waitFor(() => expect(t.state.reaction).toBeNull());
    expect(total(t, ILYRA)).toBe(0);
    await expect(
      t.party({
        type: "react",
        requestId: (held as { requestId: string }).requestId,
        characterId: MAREN,
        kind: "guard",
      }),
    ).rejects.toThrow(/Too late/);
    t.close();
  });

  it("never holds a blow at tables that don't ask", async () => {
    const t = await table([ILYRA, MAREN]);
    await t.runDm();
    expect(types(t)).not.toContain("reaction.offered");
  });
});

it("refuses party moves it doesn't know", () => {
  expect(partyMoveSchema.safeParse({ type: "win" }).success).toBe(false);
  expect(partyMoveSchema.safeParse({ type: "go" }).success).toBe(true);
});
