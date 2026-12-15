/**
 * The game server: REST for actions, a WebSocket per campaign for live events,
 * and (optionally) the built web app, so one process on a home network serves
 * the TV board and every phone.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { existsSync, createReadStream, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { z } from "zod";
import { deriveSheet, fixedFaces, type Character, type GameEvent } from "@dnd/rules-engine";
import { defaultRuleset, parsePack, type ContentPack } from "@dnd/content";
import { GameTable, rollForRequest, type DmProvider } from "@dnd/dm";
import { CampaignFiles, type CampaignMeta } from "./store.js";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

interface Live {
  meta: CampaignMeta;
  table: GameTable;
  sockets: Set<WebSocket>;
}

export interface ServerOptions {
  dataDir: string;
  provider: DmProvider;
  /** Built web app to serve (apps/web/dist). */
  webDir?: string;
}

const characterSchema = z.looseObject({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  level: z.number().int().min(1).max(20),
  raceId: z.string(),
  classId: z.string(),
  backgroundId: z.string(),
});

const bodies = {
  create: z.object({
    name: z.string().min(1).max(120),
    premise: z.string().max(2000).optional(),
    tone: z.string().max(200).optional(),
    heroes: z.array(characterSchema).max(8).default([]),
    packs: z.array(z.unknown()).max(20).default([]),
  }),
  hero: z.object({ character: characterSchema }),
  say: z.object({
    characterId: z.string(),
    text: z.string().min(1).max(2000),
    via: z.enum(["voice", "text"]).default("text"),
  }),
  roll: z.object({
    requestId: z.string(),
    faces: z.array(z.number().int().min(1).max(100)).max(40).optional(),
  }),
  undo: z.object({ eventId: z.string() }),
  move: z.object({
    id: z.string(),
    x: z.number().int().min(0).max(500),
    y: z.number().int().min(0).max(500),
    revealed: z
      .array(z.tuple([z.number().int(), z.number().int()]))
      .max(5000)
      .default([]),
  }),
};

function rulesFor(meta: CampaignMeta) {
  const packs = meta.packs.flatMap((p) => {
    const r = parsePack(p);
    return r.ok ? [r.pack as ContentPack] : [];
  });
  return defaultRuleset(packs).ruleset;
}

export function createGameServer(opts: ServerOptions) {
  const files = new CampaignFiles(opts.dataDir);
  const live = new Map<string, Live>();
  const ready = files.init();

  async function open(id: string): Promise<Live | null> {
    const cached = live.get(id);
    if (cached) return cached;
    await ready;
    const meta = await files.loadMeta(id);
    if (!meta) return null;
    const rules = rulesFor(meta);
    const table = new GameTable({
      id,
      rules,
      provider: opts.provider,
      store: files.events(id),
      sheets: () => entry.meta.heroes.map((h) => deriveSheet(h, rules)),
    });
    const entry: Live = { meta, table, sockets: new Set() };
    await table.load();
    table.subscribe((events) => broadcast(entry, { type: "events", events }));
    live.set(id, entry);
    return entry;
  }

  function broadcast(entry: Live, msg: unknown) {
    const data = JSON.stringify(msg);
    for (const ws of entry.sockets) if (ws.readyState === ws.OPEN) ws.send(data);
  }

  /** Runs the DM in the background; clients see the result over the socket. */
  function kickDm(entry: Live) {
    broadcast(entry, { type: "dm", thinking: true });
    entry.table
      .runDm()
      .catch((err: unknown) => {
        broadcast(entry, {
          type: "error",
          message: `The Dungeon Master stumbled: ${(err as Error).message}`,
        });
      })
      .finally(() => {
        broadcast(entry, {
          type: "dm",
          thinking: false,
          rejected: entry.table.lastRejected.map((r) => r.reason),
        });
      });
  }

  async function readJson(req: IncomingMessage): Promise<unknown> {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > 2_000_000) throw new HttpError(413, "Body too large");
      chunks.push(c as Buffer);
    }
    try {
      return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    } catch {
      throw new HttpError(400, "Invalid JSON");
    }
  }

  function parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const r = schema.safeParse(body);
    if (!r.success)
      throw new HttpError(
        400,
        r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      );
    return r.data;
  }

  function send(res: ServerResponse, status: number, body: unknown) {
    res.writeHead(status, {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
    });
    res.end(JSON.stringify(body));
  }

  async function newCode(): Promise<string> {
    const taken = new Set((await files.list()).map((m) => m.code));
    for (;;) {
      const code = Array.from(
        { length: 4 },
        () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
      ).join("");
      if (!taken.has(code)) return code;
    }
  }

  function joinEvent(meta: CampaignMeta, c: Character) {
    const sheet = deriveSheet(c, rulesFor(meta));
    return {
      type: "party.joined" as const,
      actor: "system",
      characterId: c.id,
      name: c.name,
      maxHp: sheet.maxHp,
      ac: sheet.armorClass.value,
      level: c.level,
      passivePerception: sheet.passivePerception,
    };
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string[]) {
    const method = req.method ?? "GET";
    if (path[0] === "health") return send(res, 200, { ok: true, dm: opts.provider.name });
    if (path[0] === "join" && path[1]) {
      await ready;
      const meta = (await files.list()).find((m) => m.code === path[1]!.toUpperCase());
      return meta
        ? send(res, 200, { id: meta.id, name: meta.name })
        : send(res, 404, { error: "No table with that code" });
    }
    if (path[0] !== "campaigns") return send(res, 404, { error: "Not found" });
    await ready;
    if (!path[1]) {
      if (method === "GET")
        return send(
          res,
          200,
          (await files.list()).map(({ id, code, name, createdAt }) => ({
            id,
            code,
            name,
            createdAt,
          })),
        );
      if (method !== "POST") return send(res, 405, { error: "Method not allowed" });
      const body = parse(bodies.create, await readJson(req));
      const meta: CampaignMeta = {
        id: randomUUID().slice(0, 8),
        code: await newCode(),
        name: body.name,
        createdAt: new Date().toISOString(),
        heroes: body.heroes as unknown as Character[],
        packs: body.packs,
      };
      for (const h of meta.heroes) deriveSheet(h, rulesFor(meta)); // throws on unknown race/class
      await files.saveMeta(meta);
      const entry = (await open(meta.id))!;
      await entry.table.append([
        {
          type: "campaign.created",
          actor: "system",
          name: meta.name,
          seed: randomInt(2 ** 31),
          ...(body.tone ? { tone: body.tone } : {}),
          ...(body.premise ? { premise: body.premise } : {}),
        },
        ...meta.heroes.map((h) => joinEvent(meta, h)),
      ]);
      kickDm(entry);
      return send(res, 201, { id: meta.id, code: meta.code });
    }
    const entry = await open(path[1]);
    if (!entry) return send(res, 404, { error: "No such campaign" });
    const action = path[2];
    if (!action && method === "GET")
      return send(res, 200, {
        meta: entry.meta,
        events: entry.table.events,
        busy: entry.table.busy,
      });
    if (method !== "POST") return send(res, 405, { error: "Method not allowed" });
    const body = await readJson(req);
    switch (action) {
      case "heroes": {
        const { character } = parse(bodies.hero, body);
        const c = character as unknown as Character;
        deriveSheet(c, rulesFor(entry.meta));
        entry.meta.heroes = [...entry.meta.heroes.filter((h) => h.id !== c.id), c];
        await files.saveMeta(entry.meta);
        if (!entry.table.state.party[c.id]) await entry.table.append([joinEvent(entry.meta, c)]);
        return send(res, 200, { ok: true });
      }
      case "say": {
        const b = parse(bodies.say, body);
        if (!entry.table.state.party[b.characterId])
          throw new HttpError(400, "That hero is not at this table");
        await entry.table.append([
          {
            type: "player.said",
            actor: b.characterId,
            characterId: b.characterId,
            text: b.text,
            via: b.via,
          },
        ]);
        kickDm(entry);
        return send(res, 202, { ok: true });
      }
      case "roll": {
        const b = parse(bodies.roll, body);
        const p = entry.table.state.pendingChecks[b.requestId];
        if (!p) throw new HttpError(409, "That roll is no longer awaited");
        const hero = entry.meta.heroes.find((h) => h.id === p.characterId);
        if (!hero) throw new HttpError(400, "Unknown hero");
        const sheet = deriveSheet(hero, rulesFor(entry.meta));
        // Players roll visible dice on their device; their faces are used when sent.
        const e = rollForRequest(
          entry.table.state,
          b.requestId,
          sheet,
          b.faces?.length ? fixedFaces(...b.faces) : Math.random,
        );
        if (e.length) await entry.table.append(e);
        kickDm(entry);
        return send(res, 202, { ok: true });
      }
      case "undo": {
        const b = parse(bodies.undo, body);
        await entry.table.undo(b.eventId);
        return send(res, 200, { ok: true });
      }
      case "move": {
        const b = parse(bodies.move, body);
        if (!entry.table.state.party[b.id]) throw new HttpError(400, "Only heroes move from here");
        await entry.table.append([
          { type: "token.moved", actor: b.id, tokenId: b.id, x: b.x, y: b.y },
          ...(b.revealed.length
            ? [{ type: "fog.revealed" as const, actor: b.id, cells: b.revealed }]
            : []),
        ]);
        return send(res, 200, { ok: true });
      }
      case "dm":
        kickDm(entry);
        return send(res, 202, { ok: true });
      default:
        return send(res, 404, { error: "Not found" });
    }
  }

  const MIME: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
  };

  function serveStatic(req: IncomingMessage, res: ServerResponse) {
    if (!opts.webDir || !existsSync(opts.webDir)) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("Web app not built. Run `pnpm build` or use `pnpm dev`.");
    }
    const root = resolve(opts.webDir);
    const url = decodeURIComponent((req.url ?? "/").split("?")[0]!);
    let file = normalize(join(root, url));
    if (!file.startsWith(root)) return send(res, 403, { error: "Forbidden" });
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://local");
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "content-type",
        "access-control-allow-methods": "GET,POST",
      });
      return res.end();
    }
    if (url.pathname.startsWith("/api/")) {
      api(req, res, url.pathname.slice(5).split("/").filter(Boolean)).catch((err: unknown) => {
        const status = err instanceof HttpError ? err.status : 500;
        send(res, status, { error: (err as Error).message });
      });
      return;
    }
    serveStatic(req, res);
  });

  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", async (ws, req) => {
    const id = new URL(req.url ?? "", "http://local").searchParams.get("campaign") ?? "";
    const entry = await open(id).catch(() => null);
    if (!entry) return ws.close(4404, "No such campaign");
    entry.sockets.add(ws);
    ws.send(
      JSON.stringify({
        type: "snapshot",
        meta: entry.meta,
        events: entry.table.events,
        busy: entry.table.busy,
      }),
    );
    ws.on("close", () => entry.sockets.delete(ws));
  });

  return { server, live, ready };
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export type { GameEvent };
