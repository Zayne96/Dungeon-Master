import { describe, expect, it } from "vitest";
import {
  EventLog,
  foldCampaign,
  currentTurn,
  roll,
  fixedFaces,
  type GameEvent,
} from "../src/index.js";

function log() {
  const l = new EventLog<GameEvent>();
  l.append({ type: "campaign.created", actor: "system", name: "The Sunken Bell", seed: 7 });
  l.append({
    type: "party.joined",
    actor: "system",
    characterId: "pc1",
    name: "Thalia",
    maxHp: 12,
    ac: 14,
    level: 1,
    slots: [2, 0, 0, 0, 0, 0, 0, 0, 0],
  });
  l.append({
    type: "monster.spawned",
    actor: "dm",
    instanceId: "g1",
    monsterId: "goblin",
    name: "Goblin",
    maxHp: 7,
    ac: 15,
    defenses: { resistances: ["fire"] },
  });
  return l;
}

describe("campaign reducer", () => {
  it("builds party and monsters", () => {
    const s = foldCampaign(log().all());
    expect(s.name).toBe("The Sunken Bell");
    expect(s.party.pc1?.hp.current).toBe(12);
    expect(s.monsters.g1?.ac).toBe(15);
  });
  it("runs initiative order and rounds", () => {
    const l = log();
    l.append({
      type: "combat.started",
      actor: "dm",
      order: [
        { id: "g1", initiative: 12 },
        { id: "pc1", initiative: 17 },
      ],
    });
    let s = foldCampaign(l.all());
    expect(currentTurn(s)?.id).toBe("pc1");
    l.append({ type: "turn.advanced", actor: "pc1" });
    l.append({ type: "turn.advanced", actor: "g1" });
    s = foldCampaign(l.all());
    expect(s.combat).toMatchObject({ round: 2, turn: 0 });
  });
  it("applies resistances to monsters and marks downed PCs unconscious", () => {
    const l = log();
    l.append({
      type: "damage.applied",
      actor: "pc1",
      targetId: "g1",
      amount: 6,
      damageType: "fire",
    });
    l.append({
      type: "damage.applied",
      actor: "g1",
      targetId: "pc1",
      amount: 12,
      damageType: "slashing",
    });
    let s = foldCampaign(l.all());
    expect(s.monsters.g1?.hp.current).toBe(4);
    expect(s.party.pc1?.conditions).toContain("unconscious");
    l.append({ type: "healed", actor: "dm", targetId: "pc1", amount: 3 });
    s = foldCampaign(l.all());
    expect(s.party.pc1?.conditions).not.toContain("unconscious");
  });
  it("tracks slots, rests, xp, items and quests", () => {
    const l = log();
    l.append({ type: "slot.spent", actor: "pc1", characterId: "pc1", level: 1 });
    l.append({ type: "slot.spent", actor: "pc1", characterId: "pc1", level: 1 });
    l.append({ type: "slot.spent", actor: "pc1", characterId: "pc1", level: 1 });
    expect(foldCampaign(l.all()).party.pc1?.slotsUsed?.[0]).toBe(2);
    l.append({ type: "rest.taken", actor: "dm", kind: "long", characterIds: ["pc1"] });
    l.append({ type: "xp.awarded", actor: "dm", amount: 50, characterIds: ["pc1"] });
    l.append({
      type: "item.gained",
      actor: "dm",
      characterId: "pc1",
      item: "potion-of-healing",
      qty: 2,
    });
    l.append({
      type: "quest.updated",
      actor: "dm",
      questId: "q1",
      title: "Ring the bell",
      status: "active",
      note: "Find the clapper",
    });
    const s = foldCampaign(l.all());
    expect(s.party.pc1).toMatchObject({
      slotsUsed: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      xp: 50,
      items: [{ item: "potion-of-healing", qty: 2 }],
    });
    expect(s.quests.q1).toEqual({
      title: "Ring the bell",
      status: "active",
      notes: ["Find the clapper"],
    });
  });
  it("answers pending checks with rolls and writes the story", () => {
    const l = log();
    l.append({
      type: "narration",
      actor: "dm",
      speaker: "Narrator",
      text: "A bell tolls beneath the water.",
    });
    l.append({
      type: "check.requested",
      actor: "dm",
      requestId: "r1",
      characterId: "pc1",
      label: "Perception",
      dc: 12,
    });
    expect(Object.keys(foldCampaign(l.all()).pendingChecks)).toEqual(["r1"]);
    l.append({
      type: "roll",
      actor: "pc1",
      label: "Perception",
      answers: "r1",
      result: { kind: "dice", roll: roll("1d20", fixedFaces(14)) },
    });
    const s = foldCampaign(l.all());
    expect(s.pendingChecks).toEqual({});
    expect(s.story.map((x) => x.kind)).toEqual(["narration", "roll"]);
    expect(s.story[1]!.speaker).toBe("Thalia");
  });
  it("undo removes an event from the fold", () => {
    const l = log();
    const hit = l.append({ type: "damage.applied", actor: "dm", targetId: "pc1", amount: 5 });
    l.append({ type: "event.undone", actor: "dm", eventId: hit.id });
    expect(foldCampaign(l.all()).party.pc1?.hp.current).toBe(12);
  });
  it("changing maps clears fog and positions", () => {
    const l = log();
    l.append({
      type: "scene.set",
      actor: "dm",
      title: "Crypt",
      description: "",
      map: { kind: "dungeon", seed: 1 },
    });
    l.append({ type: "fog.revealed", actor: "system", cells: [[1, 1]] });
    l.append({ type: "token.moved", actor: "pc1", tokenId: "pc1", x: 1, y: 1 });
    expect(Object.keys(foldCampaign(l.all()).fog)).toEqual(["1,1"]);
    l.append({
      type: "scene.set",
      actor: "dm",
      title: "Forest",
      description: "",
      map: { kind: "wilderness", seed: 2 },
    });
    const s = foldCampaign(l.all());
    expect(s.fog).toEqual({});
    expect(s.positions).toEqual({});
  });
});

describe("adventure books", () => {
  it("remembers the book and the chapter reached", () => {
    const l = new EventLog<GameEvent>();
    l.append({
      type: "campaign.created",
      actor: "system",
      name: "Frost",
      seed: 1,
      bookId: "science-of-frost",
    });
    expect(foldCampaign(l.all())).toMatchObject({ bookId: "science-of-frost", chapter: 0 });
    l.append({ type: "chapter.reached", actor: "dm", chapter: 2, title: "The Frost Cave" });
    expect(foldCampaign(l.all()).chapter).toBe(2);
  });
});

describe("playing together", () => {
  const two = () => {
    const l = log();
    l.append({
      type: "party.joined",
      actor: "system",
      characterId: "pc2",
      name: "Orsk",
      maxHp: 14,
      ac: 13,
      level: 1,
    });
    return l;
  };
  const ask = (l: EventLog<GameEvent>, mode?: "disadvantage") =>
    l.append({
      type: "check.requested",
      actor: "dm",
      requestId: "r1",
      characterId: "pc1",
      label: "Perception",
      kind: "check",
      dc: 13,
      stakes: "heard",
      ...(mode ? { mode } : {}),
    } as Parameters<typeof l.append>[0]);

  it("gathers until the story begins", () => {
    const l = new EventLog<GameEvent>();
    l.append({ type: "campaign.created", actor: "system", name: "T", seed: 1, gather: true });
    l.append({ type: "ready.changed", actor: "pc1", characterId: "pc1", on: true });
    expect(foldCampaign(l.all())).toMatchObject({ gathering: true, ready: ["pc1"] });
    l.append({ type: "ready.changed", actor: "pc1", characterId: "pc1", on: false });
    expect(foldCampaign(l.all()).ready).toEqual([]);
    l.append({ type: "story.begun", actor: "system" });
    expect(foldCampaign(l.all()).gathering).toBe(false);
  });

  it("collects each voice once before leaving", () => {
    const l = two();
    l.append({
      type: "departure.proposed",
      actor: "pc1",
      characterId: "pc1",
      text: "On we go",
      via: "text",
      agreed: [],
    });
    l.append({ type: "departure.agreed", actor: "pc2", characterIds: ["pc2", "pc1"] });
    expect(foldCampaign(l.all()).departure?.agreed).toEqual(["pc1", "pc2"]);
    l.append({ type: "departure.closed", actor: "pc1", left: true });
    expect(foldCampaign(l.all()).departure).toBeNull();
  });

  it("lets one friend help: advantage, or disadvantage undone", () => {
    const l = two();
    ask(l);
    l.append({ type: "check.helped", actor: "pc1", requestId: "r1", characterId: "pc1" });
    expect(foldCampaign(l.all()).pendingChecks.r1?.helpedBy).toBeUndefined();
    l.append({ type: "check.helped", actor: "pc2", requestId: "r1", characterId: "pc2" });
    expect(foldCampaign(l.all()).pendingChecks.r1).toMatchObject({
      helpedBy: ["pc2"],
      mode: "advantage",
      stakes: "heard",
    });
    const hard = two();
    ask(hard, "disadvantage");
    hard.append({ type: "check.helped", actor: "pc2", requestId: "r1", characterId: "pc2" });
    expect(foldCampaign(hard.all()).pendingChecks.r1?.mode).toBe("normal");
  });

  it("keeps danger between 0 and 3", () => {
    const l = log();
    l.append({ type: "danger.changed", actor: "dm", level: 9 });
    expect(foldCampaign(l.all()).danger).toBe(3);
    l.append({ type: "danger.changed", actor: "dm", level: -2 });
    expect(foldCampaign(l.all()).danger).toBe(0);
  });

  it("holds a blow until someone steps in or everyone declines", () => {
    const l = two();
    const offer = () =>
      l.append({
        type: "reaction.offered",
        actor: "g1",
        requestId: "x",
        foeId: "g1",
        targetId: "pc1",
        amount: 5,
        attack: "Scimitar",
        options: [
          { characterId: "pc1", kind: "shield" },
          { characterId: "pc2", kind: "guard" },
        ],
        rest: { left: 0, ranged: false, moved: false, total: 0, landed: 0 },
      });
    const answer = (characterId: string, kind: "guard" | null, requestId = "x") =>
      l.append({ type: "reaction.answered", actor: characterId, requestId, characterId, kind });
    offer();
    answer("pc1", null, "old");
    expect(foldCampaign(l.all()).reaction?.options).toHaveLength(2);
    answer("pc1", null);
    expect(foldCampaign(l.all()).reaction?.options).toHaveLength(1);
    answer("pc2", null);
    expect(foldCampaign(l.all()).reaction).toBeNull();
    offer();
    answer("pc2", "guard");
    expect(foldCampaign(l.all()).reaction).toBeNull();
  });
});
