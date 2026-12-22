import { describe, expect, it } from "vitest";
import { applyCampaignEvent, emptyCampaign, type GameEvent } from "@dnd/rules-engine";
import { boardPositions, mapOf } from "@dnd/dm";
import { campOf } from "../state/camp";
import { curly } from "../state/quotes";
import { partyAsk, whereTo } from "./PartyPrompts";

let n = 0;
const play = (...events: object[]) =>
  events.reduce(
    (s: ReturnType<typeof emptyCampaign>, e) =>
      applyCampaignEvent(s, {
        id: `e${n++}`,
        at: "2026-01-01T00:00:00Z",
        actor: "dm",
        ...e,
      } as GameEvent),
    emptyCampaign("t"),
  );
const join = (id: string) => ({
  type: "party.joined",
  characterId: id,
  name: id.toUpperCase(),
  maxHp: 10,
  ac: 12,
  level: 1,
});
const scene = {
  type: "scene.set",
  title: "Mill",
  description: "",
  points: [{ id: "way:0:1", kind: "way", label: "The Cellar" }],
};
const check = {
  type: "check.requested",
  requestId: "r",
  characterId: "a",
  label: "Perception",
  kind: "check",
  dc: 13,
};

describe("what a player is asked", () => {
  it("gathers first", () => {
    const s = play({ type: "campaign.created", name: "T", seed: 4, gather: true }, join("a"));
    expect(partyAsk(s, ["a"])).toEqual({ kind: "gather" });
  });

  it("asks friends for help, never the one who rolls", () => {
    const s = play(join("a"), join("b"), scene, check);
    expect(partyAsk(s, ["b"])).toEqual({ kind: "help", requestId: "r", helper: "b" });
    expect(partyAsk(s, ["a"])).toBeNull();
    const helped = applyCampaignEvent(s, {
      id: "h",
      at: "",
      actor: "b",
      type: "check.helped",
      requestId: "r",
      characterId: "b",
    });
    expect(partyAsk(helped, ["b"])).toBeNull();
  });

  it("asks everyone else before leaving, by the name of the place", () => {
    const s = play(join("a"), join("b"), scene, {
      type: "departure.proposed",
      characterId: "a",
      text: "We head on.",
      via: "text",
      pointId: "way:0:1",
      agreed: ["a"],
    });
    expect(partyAsk(s, ["b"])).toEqual({ kind: "leave", mine: true });
    expect(partyAsk(s, ["a"])).toEqual({ kind: "leave", mine: false });
    expect(whereTo(s)).toBe("head for The Cellar");
  });

  it("offers a reaction only to those who have one", () => {
    const s = play(join("a"), join("b"), {
      type: "reaction.offered",
      requestId: "x",
      foeId: "ogre-1",
      targetId: "a",
      amount: 9,
      attack: "Club",
      options: [{ characterId: "b", kind: "guard" }],
      rest: { left: 0, ranged: false, moved: false, total: 0, landed: 0 },
    });
    expect(partyAsk(s, ["b"])).toMatchObject({ kind: "react", requestId: "x" });
    expect(partyAsk(s, ["a"])).toBeNull();
  });
});

describe("the camp", () => {
  it("gives eight heroes a seat of their own, whatever the seed", () => {
    for (const seed of [1, 77, 123456, 2 ** 31 - 5]) {
      const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
      const s = campOf(
        play({ type: "campaign.created", name: "T", seed, gather: true }, ...ids.map(join)),
      );
      const at = boardPositions(mapOf(s)!, s);
      expect(new Set(ids.map((id) => `${at[id]!.x},${at[id]!.y}`)).size).toBe(8);
    }
  });

  it("is gone once the story opens", () => {
    const s = play({ type: "campaign.created", name: "T", seed: 1, gather: true }, join("a"), {
      type: "story.begun",
    });
    expect(campOf(s)).toBe(s);
  });
});

it("turns quotes the way print does", () => {
  expect(curly(`A note. "Don't follow the song," it reads.`)).toBe(
    "A note. “Don’t follow the song,” it reads.",
  );
});
