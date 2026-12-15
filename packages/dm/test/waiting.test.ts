import { describe, expect, it } from "vitest";
import type { GameEvent } from "@dnd/rules-engine";
import { foldEvents, waitingOn } from "../src/index.js";

let n = 0;
const ev = (e: object) => ({ id: `e${n++}`, at: "2026-01-01T00:00:00Z", ...e }) as GameEvent;
const base = [
  ev({ type: "campaign.created", actor: "system", name: "T", seed: 1 }),
  ev({
    type: "party.joined",
    actor: "system",
    characterId: "a",
    name: "Ash",
    maxHp: 10,
    ac: 12,
    level: 1,
  }),
  ev({
    type: "party.joined",
    actor: "system",
    characterId: "b",
    name: "Bryn",
    maxHp: 10,
    ac: 12,
    level: 1,
  }),
];
const scene = ev({ type: "scene.set", actor: "dm", title: "The mill", description: "Wet." });

describe("waitingOn", () => {
  it("waits on the DM before the first scene and while it thinks", () => {
    expect(waitingOn(foldEvents(base, "t")).kind).toBe("dm");
    expect(waitingOn(foldEvents([...base, scene], "t"), true).kind).toBe("dm");
  });

  it("waits on anyone in free play", () => {
    const w = waitingOn(foldEvents([...base, scene], "t"));
    expect(w.kind).toBe("anyone");
    expect(w.heroIds).toEqual(["a", "b"]);
  });

  it("waits on the hero a roll was called from", () => {
    const s = foldEvents(
      [
        ...base,
        scene,
        ev({
          type: "check.requested",
          actor: "dm",
          requestId: "r1",
          characterId: "b",
          label: "Dexterity save",
        }),
      ],
      "t",
    );
    const w = waitingOn(s);
    expect(w).toMatchObject({ kind: "roll", heroIds: ["b"] });
    expect(w.reason).toContain("Dexterity save");
  });

  it("follows initiative in combat, and changes key each turn", () => {
    const fight = [
      ...base,
      scene,
      ev({
        type: "combat.started",
        actor: "dm",
        order: [
          { id: "b", initiative: 15 },
          { id: "a", initiative: 9 },
        ],
      }),
    ];
    const first = waitingOn(foldEvents(fight, "t"));
    expect(first).toMatchObject({ kind: "turn", heroIds: ["b"] });
    const second = waitingOn(
      foldEvents([...fight, ev({ type: "turn.advanced", actor: "dm" })], "t"),
    );
    expect(second.heroIds).toEqual(["a"]);
    expect(second.key).not.toBe(first.key);
  });
});
