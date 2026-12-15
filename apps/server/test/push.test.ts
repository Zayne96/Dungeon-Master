import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { MockDm } from "@dnd/dm";
import { createGameServer } from "../src/app.js";
import type { PushMessage, PushSubscription } from "../src/push.js";

const dir = mkdtempSync(join(tmpdir(), "dnd-push-"));
const sent: { to: string; msg: PushMessage }[] = [];
const { server } = createGameServer({
  dataDir: dir,
  provider: new MockDm(),
  push: {
    publicKey: "test-key",
    send: async (sub: PushSubscription, msg: PushMessage) => {
      sent.push({ to: sub.endpoint, msg });
      return sub.endpoint.includes("gone") ? { gone: true } : {};
    },
  },
});
let base = "";
const hero = (id: string, name: string) => ({
  id,
  name,
  level: 1,
  raceId: "hill-dwarf",
  classId: "fighter",
  backgroundId: "acolyte",
  abilityMethod: "standard",
  baseScores: { str: 15, dex: 10, con: 14, int: 8, wis: 13, cha: 12 },
  chosenSkills: ["athletics", "perception"],
  equipment: [{ item: "longsword", qty: 1, equipped: true }],
  gold: 10,
});
const post = (path: string, body: unknown) =>
  fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const sub = (endpoint: string) => ({
  endpoint,
  keys: { p256dh: "p", auth: "a" },
});
const until = async (fn: () => boolean) => {
  for (let i = 0; i < 150; i++) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`timed out; sent: ${JSON.stringify(sent.map((s) => [s.to, s.msg.title]))}`);
};

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("turn reminders", () => {
  it("nudges the other players, and the one a roll is called from", async () => {
    expect(
      ((await (await fetch(`${base}/api/push`)).json()) as { publicKey: string }).publicKey,
    ).toBe("test-key");
    const res = await post("/api/campaigns", {
      name: "Mill",
      heroes: [hero("a", "Ash"), hero("b", "Bryn")],
    });
    const { id } = (await res.json()) as { id: string };
    // Let the opening scene land before anyone signs up.
    for (let i = 0; i < 150; i++) {
      const snap = (await (await fetch(`${base}/api/campaigns/${id}`)).json()) as {
        busy: boolean;
        events: { type: string }[];
      };
      if (!snap.busy && snap.events.some((e) => e.type === "narration")) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    for (const [who, endpoint] of [
      ["a", "https://push.example/ash"],
      ["b", "https://push.example/bryn"],
      ["b", "https://push.example/gone"],
    ] as const)
      expect(
        (
          await post(`/api/campaigns/${id}/subscribe`, {
            characterIds: [who],
            subscription: sub(endpoint),
          })
        ).status,
      ).toBe(200);
    expect(
      (
        await post(`/api/campaigns/${id}/subscribe`, {
          characterIds: ["a"],
          subscription: { endpoint: "nope" },
        })
      ).status,
    ).toBe(400);

    // Ash acts: Bryn hears the story moved on; Ash is not told about their own move.
    await post(`/api/campaigns/${id}/say`, { characterId: "a", text: "I light a candle" });
    await until(() => sent.some((s) => s.to.endsWith("/bryn")));
    expect(sent.some((s) => s.to.endsWith("/ash"))).toBe(false);
    const toBryn = sent.find((s) => s.to.endsWith("/bryn"))!;
    expect(toBryn.msg.url).toMatch(/^\/#\/join\/[A-Z]{4}$/);

    // The dead subscription was pruned after its first failure.
    const before = sent.filter((s) => s.to.endsWith("/gone")).length;
    expect(before).toBe(1);
    const count = sent.length;
    await post(`/api/campaigns/${id}/say`, { characterId: "b", text: "I search the room" });
    await until(() => sent.length > count);
    // The scripted DM answers a search with a check from Bryn: only Bryn is told.
    const latest = sent.slice(count);
    expect(latest.every((s) => s.to.endsWith("/bryn"))).toBe(true);
    expect(latest[0]!.msg.title).toBe("Bryn, you're up");
    expect(sent.filter((s) => s.to.endsWith("/gone")).length).toBe(1);
  });
});
