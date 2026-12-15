import { describe, it, expect } from "vitest";
import { chapel, defaultRuleset } from "@dnd/content";
import { deriveSheet } from "@dnd/rules-engine";
import { start, view, act, answer, parseReply, type Game } from "./game";
const sheet = deriveSheet(chapel.guest, defaultRuleset().ruleset);
const game = start(sheet);
function go(g: Game, ...targets: string[]) {
  return targets.reduce((s, t) => {
    const i = view(s).choices.findIndex((c) => c.to === t);
    expect(i, t).toBeGreaterThanOrEqual(0);
    return act(s, sheet, i);
  }, g);
}
describe("chapel", () => {
  it("starts with one signed receipt and remembers the trade", () => {
    const g = go(game, "widow", "gift", "return", "welcome");
    expect(view(g).items).toEqual([chapel.key]);
    expect(view(g).choices.some((c) => c.to === "gift")).toBe(false);
    expect(view(go(g, "landing", "unlocked", "return", "unlocked")).items).toEqual([chapel.key]);
  });
  it("saves a pending request and resolves it once", () => {
    const g: Game = JSON.parse(JSON.stringify(go(game, "tower", "cipher")));
    expect(act(g, sheet, 1)).toBe(g);
    expect(answer(g, "stale")).toBe(g);
    const resolved = answer(g, g.pending!.id, () => 0.99);
    expect(answer(resolved, g.pending!.id)).toBe(resolved);
    expect(view(resolved).items).toContain(chapel.rubbing);
    expect(view(resolved).state.pendingChecks).toEqual({});
    expect(view(go(resolved, "return", "tower", "vault", "escape")).room.finale).toBe(true);
  });
  it("offers an alternate way in after failure", () => {
    const g = go(game, "tower", "cipher");
    const loss = answer(g, g.pending!.id, () => 0);
    expect(view(go(loss, "listen", "vault", "ring")).room.finale).toBe(true);
  });
  it("checks untrusted suggestions and preserves custom consequences", () => {
    expect(() => parseReply({ choice: 6 }, 3)).toThrow();
    expect(() => parseReply({ text: "test", skill: "not-real" }, 3)).toThrow();
    const reply = parseReply(
      { text: "A voice answers.", skill: "insight", dc: 10, pass: "A lie.", fail: "Silence." },
      3,
    );
    const g = act(game, sheet, { input: "I sing to the lake", reply });
    const done = answer(g, g.pending!.id, () => 0);
    expect(view(done).state.story.at(-1)?.text).toBe("Silence.");
    expect(view(done).here).toBe("road");
  });
  it("has no dangling links or unwinnable branches", () => {
    const seen = new Set<string>(),
      ends = new Set<string>();
    function traverse(g: Game) {
      const { room, choices, here, visited } = view(g);
      const key = [
        here,
        ...[...visited]
          .filter((p) => ["gift", "promise", "boat", "cipher", "smear", "unlocked"].includes(p))
          .sort(),
      ].join();
      if (seen.has(key)) return;
      seen.add(key);
      if (room.finale) {
        ends.add(here);
        return;
      }
      expect(choices.length).toBeGreaterThan(0);
      choices.forEach((_, i) => {
        const next = act(g, sheet, i);
        if (next.pending) {
          traverse(answer(next, next.pending.id, () => 0));
          traverse(answer(next, next.pending.id, () => 0.99));
        } else traverse(next);
      });
    }
    traverse(game);
    expect(ends.size).toBe(5);
  });
});
