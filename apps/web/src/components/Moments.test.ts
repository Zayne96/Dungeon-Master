import { describe, expect, it } from "vitest";
import type { CampaignState } from "@dnd/rules-engine";
import { momentBetween } from "./Moments";

const story = (over: object) =>
  ({
    eventCount: 1,
    name: "The Mill",
    scene: { title: "A1. Cellar" },
    party: { h: { hp: { current: 5 } } },
    monsters: {},
    quests: {},
    combat: null,
    ...over,
  }) as unknown as CampaignState;
const fight = {
  combat: { round: 1 },
  monsters: {
    a: { name: "Skeleton 1", hp: { current: 9 } },
    b: { name: "Skeleton 2", hp: { current: 9 } },
  },
};

describe("moments", () => {
  it("names a new place without its map key, and stays quiet otherwise", () => {
    expect(momentBetween(null, story({}))).toMatchObject({ kind: "place", title: "Cellar" });
    expect(momentBetween(story({}), story({ eventCount: 2 }))).toBeNull();
  });

  it("marks a fight starting, won and lost", () => {
    expect(momentBetween(story({}), story(fight))).toMatchObject({
      kind: "fight",
      sub: "Skeleton",
    });
    expect(momentBetween(story(fight), story({}))?.kind).toBe("won");
    expect(momentBetween(story(fight), story({ party: { h: { hp: { current: 0 } } } }))?.kind).toBe(
      "lost",
    );
  });

  it("closes a finished quest", () => {
    const q = (status: string) => story({ quests: { q: { title: "The song", status } } });
    expect(momentBetween(q("active"), q("completed"))).toMatchObject({
      kind: "end",
      sub: "The song",
    });
  });
});
