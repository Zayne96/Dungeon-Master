import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import { MockDm } from "@dnd/dm";
import { createGameServer } from "../src/app.js";

const dir = mkdtempSync(join(tmpdir(), "dnd-"));
const { server } = createGameServer({ dataDir: dir, provider: new MockDm() });
let base = "";

const hero = {
  id: "pc-1",
  name: "Brannoc",
  level: 1,
  raceId: "hill-dwarf",
  classId: "fighter",
  backgroundId: "acolyte",
  abilityMethod: "standard",
  baseScores: { str: 15, dex: 10, con: 14, int: 8, wis: 13, cha: 12 },
  chosenSkills: ["athletics", "perception"],
  equipment: [{ item: "longsword", qty: 1, equipped: true }],
  gold: 10,
};

const post = (path: string, body: unknown) =>
  fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const until = async (fn: () => Promise<boolean>) => {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("timed out");
};

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("game server", () => {
  it("creates a table, joins by code, streams events and persists them", async () => {
    const res = await post("/api/campaigns", { name: "Mill", heroes: [hero] });
    expect(res.status).toBe(201);
    const { id, code } = (await res.json()) as { id: string; code: string };
    expect(code).toMatch(/^[A-Z]{4}$/);
    expect(
      ((await (await fetch(`${base}/api/join/${code.toLowerCase()}`)).json()) as { id: string }).id,
    ).toBe(id);

    const ws = new WebSocket(`${base.replace("http", "ws")}/ws?campaign=${id}`);
    const seen: string[] = [];
    ws.on("message", (d) => {
      const m = JSON.parse(String(d)) as { type: string; events?: { type: string }[] };
      if (m.events) seen.push(...m.events.map((e) => e.type));
    });
    await until(async () => seen.includes("narration"));

    expect(
      (await post(`/api/campaigns/${id}/say`, { characterId: "pc-1", text: "I search for clues" }))
        .status,
    ).toBe(202);
    await until(async () => seen.includes("check.requested"));
    const snap = (await (await fetch(`${base}/api/campaigns/${id}`)).json()) as {
      events: { type: string; requestId?: string }[];
    };
    const req = snap.events.find((e) => e.type === "check.requested")!;
    expect(
      (await post(`/api/campaigns/${id}/roll`, { requestId: req.requestId, faces: [18] })).status,
    ).toBe(202);
    await until(async () => seen.filter((t) => t === "narration").length >= 3);
    ws.close();

    expect(
      (await post(`/api/campaigns/${id}/say`, { characterId: "ghost", text: "boo" })).status,
    ).toBe(400);
    expect((await post(`/api/campaigns/${id}/roll`, { requestId: "nope" })).status).toBe(409);
    // No fight, so nothing to dodge; and nonsense is refused outright
    const act = (action: unknown) =>
      post(`/api/campaigns/${id}/act`, { characterId: "pc-1", action });
    expect((await act({ type: "dodge" })).status).toBe(409);
    expect((await act({ type: "win" })).status).toBe(400);

    // A fresh server over the same folder sees the same log.
    const again = createGameServer({ dataDir: dir, provider: new MockDm() });
    await new Promise<void>((r) => again.server.listen(0, "127.0.0.1", r));
    const port = (again.server.address() as AddressInfo).port;
    const reloaded = (await (
      await fetch(`http://127.0.0.1:${port}/api/campaigns/${id}`)
    ).json()) as { events: unknown[] };
    expect(reloaded.events.length).toBeGreaterThan(snap.events.length);
    again.server.close();
  });

  it("holds the story until the players are ready", async () => {
    const res = await post("/api/campaigns", { name: "Mill", heroes: [hero], gather: true });
    const { id } = (await res.json()) as { id: string };
    const types = async () =>
      (
        (await (await fetch(`${base}/api/campaigns/${id}`)).json()) as {
          events: { type: string }[];
        }
      ).events.map((e) => e.type);
    expect(await types()).not.toContain("narration");
    const party = (move: unknown) => post(`/api/campaigns/${id}/party`, { move });
    expect((await party({ type: "dance" })).status).toBe(400);
    // A tap that arrives after the question is settled changes nothing.
    expect((await party({ type: "agree", characterIds: ["pc-1"] })).status).toBe(200);
    expect(await types()).not.toContain("departure.agreed");
    expect((await party({ type: "ready", characterIds: ["pc-1"], on: true })).status).toBe(200);
    await until(async () => (await types()).includes("narration"));
    expect(await types()).toContain("story.begun");
  });

  it("rejects bad input", async () => {
    expect((await post("/api/campaigns", { name: "" })).status).toBe(400);
    expect((await fetch(`${base}/api/campaigns/zzzz`)).status).toBe(404);
  });
});

describe("adventure books", () => {
  it("lists built-in and imported books and starts a table in one", async () => {
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(join(dir, "books"), { recursive: true });
    writeFileSync(
      join(dir, "books", "mine.json"),
      JSON.stringify({
        id: "my-own-book",
        title: "My Own Book",
        summary: "A book on this computer.",
        personal: true,
        chapters: [
          {
            title: "One",
            summary: "It begins.",
            scenes: [{ title: "A hall", description: "Dusty." }],
          },
        ],
      }),
    );
    const books = (await (await fetch(`${base}/api/books`)).json()) as {
      id: string;
      source: string;
      personal: boolean;
    }[];
    expect(books.find((b) => b.id === "aid-the-elderly")?.source).toBe("built-in");
    expect(books.find((b) => b.id === "my-own-book")).toMatchObject({
      source: "this computer",
      personal: true,
    });

    expect(
      (await post("/api/campaigns", { name: "X", bookId: "nope", heroes: [hero] })).status,
    ).toBe(400);
    const res = await post("/api/campaigns", {
      name: "Mine",
      bookId: "my-own-book",
      heroes: [hero],
    });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    await until(async () => {
      const got = (await (await fetch(`${base}/api/campaigns/${id}`)).json()) as {
        meta: { bookId?: string };
        events: { type: string; title?: string }[];
      };
      return (
        got.meta.bookId === "my-own-book" &&
        got.events.some((e) => e.type === "scene.set" && e.title === "A hall")
      );
    });
  });

  it("uploads a campaign file and builds each scene's map from its words", async () => {
    const md = [
      "# The Drowned Chapel",
      "",
      "## Chapter 1: Below the Chapel",
      "",
      "### The Flooded Crypt",
      "Black water stands knee deep between the tombs. A cracked altar rises at the far end, and the dark is broken only by a guttering candle.",
      "",
      "### The Ossuary",
      "Bones are stacked to the ceiling in narrow niches. Old pillars hold up the vault, and a chest of offerings sits in a dusty corner.",
      "",
      "## Chapter 2: Market Day",
      "",
      "The town square is bright and loud. Stalls crowd around the old well and merchants shout over the noise of the crowd and the carts.",
    ].join("\n");
    expect(
      (
        await fetch(`${base}/api/books/import`, {
          method: "POST",
          headers: { "x-filename": "virus.exe" },
          body: "hi",
        })
      ).status,
    ).toBe(400);
    const up = await fetch(`${base}/api/books/import`, {
      method: "POST",
      headers: {
        "content-type": "text/markdown",
        "x-filename": encodeURIComponent("drowned chapel.md"),
      },
      body: md,
    });
    expect(up.status).toBe(202);
    const job = (await up.json()) as { id: string };
    let done: { status: string; error?: string; book?: { id: string; scenes: number } } = {
      status: "",
    };
    await until(async () => {
      done = (await (await fetch(`${base}/api/books/import/${job.id}`)).json()) as typeof done;
      return done.status === "done" || done.status === "failed";
    });
    expect(done.error).toBeUndefined();
    expect(done.book).toMatchObject({ id: "the-drowned-chapel" });
    expect(done.book!.scenes).toBeGreaterThanOrEqual(3);

    const res = await post("/api/campaigns", {
      name: "Chapel",
      bookId: "the-drowned-chapel",
      heroes: [hero],
    });
    const { id } = (await res.json()) as { id: string };
    let scene: { title?: string; map?: { kind: string; plan?: { features?: string[] } } } = {};
    await until(async () => {
      const got = (await (await fetch(`${base}/api/campaigns/${id}`)).json()) as {
        events: (typeof scene & { type: string })[];
      };
      scene = got.events.find((e) => e.type === "scene.set") ?? {};
      return Boolean(scene.title);
    });
    expect(scene.title).toBe("The Flooded Crypt");
    expect(scene.map?.kind).toBe("dungeon");
    expect(scene.map?.plan?.features).toContain("altar");
  });
});
