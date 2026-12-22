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
import { deriveSheet, type Character, type GameEvent } from "@dnd/rules-engine";
import { defaultRuleset, parsePack, type CampaignBook, type ContentPack } from "@dnd/content";
import {
  GameTable,
  NotAllowed,
  heroActionSchema,
  partyMoveSchema,
  replayFaces,
  rollForRequest,
  waitingOn,
  type DmProvider,
  type HeroAction,
} from "@dnd/dm";
import { CampaignFiles, type CampaignMeta } from "./store.js";
import { subscriptionSchema, type PushSender } from "./push.js";
import type { TtsProvider } from "./tts.js";
import { listing, loadLocalBooks } from "./books.js";
import { lanAddresses } from "./lan.js";
import { BookImports, UPLOAD_MAX, type Outliner } from "./book-upload.js";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

interface Live {
  meta: CampaignMeta;
  table: GameTable;
  sockets: Set<WebSocket>;
  /** The last thing players were nudged about, so each wait is announced once. */
  lastNudge: string | null;
  /** The hero who acted last; they are not nudged about their own move. */
  lastActor: string | null;
}

export interface ServerOptions {
  dataDir: string;
  provider: DmProvider;
  /** Built web app to serve (apps/web/dist). */
  webDir?: string;
  /** Web Push for turn reminders; omitted when the server has no keys. */
  push?: { publicKey: string; send: PushSender };
  /** Premium narration voice; omitted when devices should use their own voices. */
  tts?: TtsProvider;
  /** Claude's book outliner, for uploaded campaigns; without it chapters come from headings. */
  outliner?: Outliner;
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
    bookId: z.string().max(120).optional(),
    tone: z.string().max(200).optional(),
    heroes: z.array(characterSchema).max(8).default([]),
    packs: z.array(z.unknown()).max(20).default([]),
    /** Hold the story until the players say they are ready. */
    gather: z.boolean().default(false),
  }),
  hero: z.object({ character: characterSchema }),
  say: z.object({
    characterId: z.string(),
    text: z.string().min(1).max(2000),
    via: z.enum(["voice", "text"]).default("text"),
    pointId: z.string().max(200).optional(),
    /** Other heroes the same player runs: nobody has to ask them. */
    speaksFor: z.array(z.string().max(80)).max(8).default([]),
  }),
  party: z.object({ move: partyMoveSchema }),
  act: z.object({
    characterId: z.string(),
    action: heroActionSchema,
    faces: z.array(z.number().int().min(1).max(100)).max(60).optional(),
  }),
  roll: z.object({
    requestId: z.string(),
    faces: z.array(z.number().int().min(1).max(100)).max(40).optional(),
  }),
  undo: z.object({ eventId: z.string() }),
  subscribe: z.object({
    characterIds: z.array(z.string().max(80)).min(1).max(8),
    subscription: subscriptionSchema,
  }),
  unsubscribe: z.object({ endpoint: z.string().max(2000) }),
  tts: z.object({
    text: z.string().min(1).max(3000),
    mood: z.string().max(20).optional(),
    voice: z.string().max(40).optional(),
  }),
  move: z.object({
    id: z.string(),
    x: z.number().int().min(0).max(500),
    y: z.number().int().min(0).max(500),
  }),
};

function builtFor(meta: CampaignMeta) {
  const packs = meta.packs.flatMap((p) => {
    const r = parsePack(p);
    return r.ok ? [r.pack as ContentPack] : [];
  });
  return defaultRuleset(packs);
}
const rulesFor = (meta: CampaignMeta) => builtFor(meta).ruleset;

export function createGameServer(opts: ServerOptions) {
  const files = new CampaignFiles(opts.dataDir);
  const live = new Map<string, Live>();
  const ready = files.init();
  const booksDir = join(opts.dataDir, "books");
  const imports = new BookImports(booksDir, opts.outliner);

  /** A book by id: the table's packs and built-ins first, then this computer's imports. */
  async function findBook(meta: CampaignMeta, id: string): Promise<CampaignBook | undefined> {
    return (
      builtFor(meta).campaigns[id] ?? (await loadLocalBooks(booksDir)).find((b) => b.id === id)
    );
  }

  async function open(id: string): Promise<Live | null> {
    const cached = live.get(id);
    if (cached) return cached;
    await ready;
    const meta = await files.loadMeta(id);
    if (!meta) return null;
    const rules = rulesFor(meta);
    const book = meta.bookId ? await findBook(meta, meta.bookId) : undefined;
    if (meta.bookId && !book) console.warn(`Campaign ${id}: book ${meta.bookId} is missing`);
    const table = new GameTable({
      id,
      rules,
      provider: opts.provider,
      store: files.events(id),
      sheets: () => entry.meta.heroes.map((h) => deriveSheet(h, rules)),
      book: () => book,
      beat: 1700,
      reactionWait: 9000,
      onThinking: (thinking) => broadcast(entry, { type: "dm", thinking }),
    });
    const entry: Live = { meta, table, sockets: new Set(), lastNudge: null, lastActor: null };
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
          thinking: entry.table.thinking,
          rejected: entry.table.lastRejected.map((r) => r.reason),
        });
        void nudge(entry).catch((err: unknown) =>
          console.warn(`Turn reminder failed: ${(err as Error).message}`),
        );
      });
  }

  /** Tells the heroes the table now waits on, on every device they asked to be told on. */
  async function nudge(entry: Live) {
    if (!opts.push) return;
    const state = entry.table.state;
    const w = waitingOn(state, entry.table.busy);
    if (w.kind === "dm") return;
    const lastNarration = [...entry.table.events].reverse().find((e) => e.type === "narration");
    const key = w.kind === "anyone" ? `${w.key}:${lastNarration?.id ?? ""}` : w.key;
    if (key === entry.lastNudge) return;
    entry.lastNudge = key;
    const subsFile = files.subscribers(entry.meta.id);
    const subs = await subsFile.load();
    const snippet =
      lastNarration?.type === "narration"
        ? lastNarration.text.length > 140
          ? `${lastNarration.text.slice(0, 137).trimEnd()}…`
          : lastNarration.text
        : w.reason;
    for (const sub of subs) {
      const mine = sub.characterIds.filter((id) => w.heroIds.includes(id));
      if (!mine.length) continue;
      // In free play, the player who just acted already knows.
      if (w.kind === "anyone" && entry.lastActor && sub.characterIds.includes(entry.lastActor))
        continue;
      const name = state.party[mine[0]!]?.name ?? "Adventurer";
      const result = await opts.push.send(sub.subscription, {
        title: w.kind === "anyone" ? entry.meta.name : `${name}, you're up`,
        body: w.kind === "anyone" ? snippet : w.reason,
        url: `/#/join/${entry.meta.code}`,
        tag: `table-${entry.meta.id}`,
      });
      if (result.gone) await subsFile.remove(sub.subscription.endpoint);
    }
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

  async function readBytes(req: IncomingMessage, max: number): Promise<Buffer> {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > max) throw new HttpError(413, "That file is too large (80 MB at most)");
      chunks.push(c as Buffer);
    }
    return Buffer.concat(chunks);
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
    if (path[0] === "health") {
      // Addresses other devices on the network can use, for invite links made on this computer.
      const port = /:(\d+)$/.exec(req.headers.host ?? "")?.[1];
      const lan = lanAddresses().map((ip) => `http://${ip}${port ? `:${port}` : ""}`);
      return send(res, 200, {
        ok: true,
        dm: opts.provider.name,
        push: Boolean(opts.push),
        tts: opts.tts?.name ?? null,
        lan,
      });
    }
    if (path[0] === "tts") {
      if (!opts.tts) return send(res, 404, { error: "No narration voice on this server" });
      if (method !== "POST") return send(res, 405, { error: "Method not allowed" });
      const b = parse(bodies.tts, await readJson(req));
      const out = await opts.tts.synthesize(b.text, b.mood, b.voice);
      res.writeHead(200, {
        "content-type": out.contentType,
        "content-length": out.audio.length,
        "cache-control": "private, max-age=86400",
        "access-control-allow-origin": "*",
      });
      return res.end(out.audio);
    }
    if (path[0] === "books" && path[1] === "import") {
      if (method === "POST" && !path[2]) {
        const name = decodeURIComponent(String(req.headers["x-filename"] ?? ""));
        const title = decodeURIComponent(String(req.headers["x-title"] ?? ""));
        if (!name) return send(res, 400, { error: "Missing file name" });
        const bytes = await readBytes(req, UPLOAD_MAX);
        if (!bytes.length) return send(res, 400, { error: "The file is empty" });
        try {
          return send(res, 202, imports.start(name, bytes, title || undefined));
        } catch (err) {
          return send(res, 400, { error: (err as Error).message });
        }
      }
      const job = path[2] ? imports.get(path[2]) : undefined;
      return job ? send(res, 200, job) : send(res, 404, { error: "No such upload" });
    }
    if (path[0] === "books" && method === "GET") {
      const builtIn = Object.values(defaultRuleset().campaigns).map((b) => listing(b, "built-in"));
      const local = (await loadLocalBooks(booksDir)).map((b) => listing(b, "this computer"));
      return send(res, 200, [...builtIn, ...local]);
    }
    if (path[0] === "push") return send(res, 200, { publicKey: opts.push?.publicKey ?? null });
    if (path[0] === "join" && path[1]) {
      await ready;
      const meta = (await files.list()).find((m) => m.code === path[1]!.toUpperCase());
      return meta
        ? send(res, 200, {
            id: meta.id,
            name: meta.name,
            code: meta.code,
            heroes: meta.heroes.map((h) => ({ id: h.id, name: h.name })),
          })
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
        ...(body.bookId ? { bookId: body.bookId } : {}),
      };
      const book = body.bookId ? await findBook(meta, body.bookId) : undefined;
      if (body.bookId && !book)
        return send(res, 400, { error: `No adventure called ${body.bookId}` });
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
          ...(book ? { bookId: book.id } : {}),
          ...(body.gather ? { gather: true } : {}),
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
        busy: entry.table.thinking,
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
        broadcast(entry, { type: "meta", meta: entry.meta });
        if (!entry.table.state.party[c.id]) await entry.table.append([joinEvent(entry.meta, c)]);
        return send(res, 200, { ok: true });
      }
      case "say": {
        const b = parse(bodies.say, body);
        if (!entry.table.state.party[b.characterId])
          throw new HttpError(400, "That hero is not at this table");
        await entry.table.say(b.characterId, b.text, b.via, b.pointId, false, b.speaksFor);
        entry.lastActor = b.characterId;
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
          b.faces?.length ? replayFaces(b.faces) : Math.random,
        );
        if (e.length) await entry.table.append(e);
        entry.lastActor = p.characterId;
        kickDm(entry);
        return send(res, 202, { ok: true });
      }
      case "undo": {
        const b = parse(bodies.undo, body);
        await entry.table.undo(b.eventId);
        return send(res, 200, { ok: true });
      }
      case "act": {
        const b = parse(bodies.act, body);
        await entry.table.act(b.characterId, b.action as HeroAction, b.faces, false);
        entry.lastActor = b.characterId;
        kickDm(entry);
        return send(res, 202, { ok: true });
      }
      case "move": {
        const b = parse(bodies.move, body);
        await entry.table.move(b.id, b.x, b.y, false);
        kickDm(entry);
        return send(res, 200, { ok: true });
      }
      case "party": {
        const b = parse(bodies.party, body);
        await entry.table.party(b.move, false);
        kickDm(entry);
        return send(res, 200, { ok: true });
      }
      case "subscribe": {
        const b = parse(bodies.subscribe, body);
        await files.subscribers(entry.meta.id).add({ ...b, addedAt: new Date().toISOString() });
        return send(res, 200, { ok: true });
      }
      case "unsubscribe": {
        const b = parse(bodies.unsubscribe, body);
        await files.subscribers(entry.meta.id).remove(b.endpoint);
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
    ".mjs": "text/javascript",
    ".wasm": "application/wasm",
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
    // Pages and the service worker are always checked for a newer build; hashed assets never change.
    const hashed = /[\\/]assets[\\/].+-[A-Za-z0-9_-]{8,}\.\w+$/.test(file);
    res.writeHead(200, {
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
      "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
    });
    createReadStream(file).pipe(res);
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://local");
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "content-type, x-filename, x-title",
        "access-control-allow-methods": "GET,POST",
      });
      return res.end();
    }
    if (url.pathname.startsWith("/api/")) {
      api(req, res, url.pathname.slice(5).split("/").filter(Boolean)).catch((err: unknown) => {
        const status =
          err instanceof HttpError ? err.status : err instanceof NotAllowed ? 409 : 500;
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
        busy: entry.table.thinking,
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
