/**
 * Tables without a game server: the device on the TV hosts the game in its
 * browser tab, and phones connect to it directly (WebRTC data channels).
 * A public PeerJS broker only introduces the devices; game data flows between
 * them. The room code names the host.
 *
 * The host answers the same requests the game server does (join, say, roll,
 * move, undo) and pushes the same messages its WebSocket sends, so the phone
 * side reuses the remote table client.
 */
import type { DataConnection, Peer, PeerOptions } from "peerjs";

/** The `server` value of a table reached through its host device. */
export const PEER = "peer";

const PREFIX = "dnd-digital-table-";
const peerId = (code: string) => `${PREFIX}${code.trim().toUpperCase()}`;

/** A broker of your own (`dd.peerServer` = https://host:port/path), else PeerJS's public one. */
function options(): PeerOptions {
  const custom = typeof localStorage !== "undefined" ? localStorage.getItem("dd.peerServer") : null;
  if (!custom) return { debug: 0 };
  const u = new URL(custom);
  return {
    debug: 0,
    host: u.hostname,
    port: Number(u.port || (u.protocol === "https:" ? 443 : 80)),
    path: u.pathname || "/",
    secure: u.protocol === "https:",
  };
}

const LIBRARY_LOST = "The game could not load. Reload this page.";

/** Null when `wanted` says no by the time the library is here: then nothing is opened at all. */
async function newPeer(wanted: () => boolean, id?: string, token?: string): Promise<Peer | null> {
  const { Peer } = await import("peerjs").catch(() => {
    throw new Error(LIBRARY_LOST);
  });
  if (!wanted()) return null;
  const o = { ...options(), ...(token ? { token } : {}) };
  return id ? new Peer(id, o) : new Peer(o);
}

/**
 * PeerJS drops any JSON message over 16,300 bytes, so a full closet or a long
 * story never arrived. Bigger messages travel in parts.
 */
const PART_CHARS = 3500;
const WHOLE_CHARS = 5000;
type Part = { t: "part"; id: number; n: number; of: number; d: string };

let partId = 0;
export function split(msg: object): object[] {
  const text = JSON.stringify(msg);
  // One character is at most three bytes, so this always fits.
  if (text.length <= WHOLE_CHARS) return [msg];
  const id = ++partId;
  const of = Math.ceil(text.length / PART_CHARS);
  return Array.from({ length: of }, (_, n) => ({
    t: "part",
    id,
    n,
    of,
    d: text.slice(n * PART_CHARS, (n + 1) * PART_CHARS),
  }));
}

/** Puts parts back together; returns a message once it is whole. */
export class Joiner {
  private open = new Map<number, string[]>();
  take(raw: unknown): unknown {
    const m = raw as Part | null;
    if (m?.t !== "part") return raw;
    const got = this.open.get(m.id) ?? [];
    got[m.n] = m.d;
    this.open.set(m.id, got);
    // The channel keeps order, so the last part completes the message.
    if (m.n !== m.of - 1) return null;
    this.open.delete(m.id);
    return JSON.parse(got.join(""));
  }
}

const post = (conn: DataConnection, msg: object) => {
  for (const m of split(msg)) conn.send(m);
};

export type HostMessage =
  | { t: "res"; id: number; ok: boolean; data?: unknown; error?: string }
  | { t: "push"; msg: unknown };

type ClientMessage = { t: "req"; id: number; path: string; body?: unknown };

export type Handler = (path: string, body: unknown) => Promise<unknown>;

/** Proves to the broker that a reloaded page is the same host, so it gets its code back at once. */
function hostToken(code: string): string {
  const key = `dd.host.${code}`;
  const token = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  try {
    const kept = sessionStorage.getItem(key);
    if (kept) return kept;
    sessionStorage.setItem(key, token);
  } catch {
    /* private mode: the code comes back a little later */
  }
  return token;
}

/** The host side: listens under the room code and answers requests. */
export class PeerHost {
  private peer: Peer | null = null;
  private conns = new Set<DataConnection>();
  private closed = false;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The current peer has held the room code, so it can go back to the broker as itself. */
  private held = false;
  status: "starting" | "open" | "taken" | "offline" = "starting";
  onStatus?: (s: PeerHost["status"]) => void;

  constructor(
    private code: string,
    private handle: Handler,
    /** What a phone receives as soon as it connects. */
    private hello: () => unknown,
  ) {
    void this.start();
    window.addEventListener("online", this.wake);
    document.addEventListener("visibilitychange", this.wake);
  }

  private setStatus(s: PeerHost["status"]) {
    if (s !== this.status) console.info(`[table host] ${s}`);
    this.status = s;
    this.onStatus?.(s);
  }

  private later(wait: number) {
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.resume(), wait);
  }

  /** Back online or back on screen: don't sit out the rest of a long wait. */
  private wake = () => {
    if (document.visibilityState === "visible" && this.status !== "open" && !this.peer?.open)
      this.later(300);
  };

  /** Gets back to the broker. Phones already connected keep playing meanwhile. */
  private async resume() {
    if (this.closed || this.peer?.open) return;
    if (this.held && this.peer && !this.peer.destroyed && this.peer.disconnected) {
      this.peer.reconnect();
      return this.later(8000);
    }
    await this.start();
  }

  private async start() {
    if (this.closed) return;
    clearTimeout(this.timer);
    if (this.peer && !this.peer.destroyed) {
      // The broker must see the old line close first, or it takes the new one for the old.
      this.peer.destroy();
      return this.later(800);
    }
    let peer: Peer | null;
    try {
      peer = await newPeer(() => !this.closed, peerId(this.code), hostToken(this.code));
    } catch {
      this.setStatus("offline");
      return this.later(5000);
    }
    if (!peer) return;
    this.peer = peer;
    this.held = false;
    // No word from the broker at all: begin again.
    this.later(8000);
    peer.on("open", () => {
      clearTimeout(this.timer);
      this.held = true;
      this.retry = 0;
      this.setStatus("open");
    });
    peer.on("connection", (conn) => {
      const joiner = new Joiner();
      conn.on("open", () => {
        this.conns.add(conn);
        post(conn, { t: "push", msg: this.hello() });
      });
      conn.on("data", (raw) => {
        const m = joiner.take(raw);
        if (m) void this.answer(conn, m as ClientMessage);
      });
      conn.on("close", () => this.conns.delete(conn));
      conn.on("error", () => {
        if (!conn.open) this.conns.delete(conn);
      });
    });
    peer.on("error", (err) => {
      if (peer !== this.peer) return;
      const type = (err as { type?: string }).type;
      // One phone's trouble is not the table's.
      if (type === "peer-unavailable" || type === "webrtc") return;
      if (type === "unavailable-id") {
        // Often our own earlier page, which the broker lets go of within a minute.
        if (++this.retry > 2) this.setStatus("taken");
        return this.later(Math.min(10000, 1500 * this.retry));
      }
      this.setStatus("offline");
      this.later(Math.min(15000, 1000 * 2 ** this.retry++));
    });
    peer.on("disconnected", () => {
      if (peer === this.peer && !peer.destroyed)
        this.later(Math.min(15000, 1000 * 2 ** this.retry));
    });
  }

  private async answer(conn: DataConnection, m: ClientMessage) {
    if (m.t !== "req") return;
    let res: HostMessage;
    try {
      const data = m.path === "ping" ? null : await this.handle(m.path, m.body);
      res = { t: "res", id: m.id, ok: true, data };
    } catch (e) {
      res = { t: "res", id: m.id, ok: false, error: (e as Error).message };
    }
    if (conn.open) post(conn, res);
  }

  /** Sends a message to every connected phone. */
  broadcast(msg: unknown) {
    for (const c of this.conns) if (c.open) post(c, { t: "push", msg });
  }

  get players() {
    return this.conns.size;
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    window.removeEventListener("online", this.wake);
    document.removeEventListener("visibilitychange", this.wake);
    for (const c of this.conns) c.close();
    this.peer?.destroy();
  }
}

/** Why a phone is not at the table (yet). */
export type Trouble = "library" | "broker" | "no-table" | "no-path";
export const TROUBLE: Record<Trouble, string> = {
  library: LIBRARY_LOST,
  broker: "This phone can't get online to look for the table. Check its internet connection.",
  "no-table":
    "No open table has that code. Check the code on the TV, and that the game is still open there.",
  "no-path":
    "The table is there, but this phone can't reach it. Put the phone on the same Wi-Fi as the TV's computer (not a guest network), turn off any VPN, and try again.",
};

/** How long an attempt may take before a fresh one starts: introductions sometimes get lost, and slow networks need longer. */
const FIRST_MS = 6000;
const ATTEMPT_MS = 10000;
const PING_MS = 5000;
/** Silence longer than this means the connection is gone, whatever the browser says. */
const SILENT_MS = 14000;

interface Waiting {
  msg: ClientMessage;
  /** Safe to send again on a new connection. */
  again: boolean;
  ok: (v: unknown) => void;
  fail: (e: Error) => void;
}

/** The phone side: one connection to a host, with requests and pushed messages. */
export class PeerLink {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private seq = 0;
  private waiting = new Map<number, Waiting>();
  private closed = false;
  private retry = 0;
  /** Counts attempts, so late news about an old one is ignored. */
  private attempt = 0;
  private heard = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pulse: ReturnType<typeof setInterval>;
  trouble: Trouble | null = null;

  constructor(
    private code: string,
    private on: {
      message?: (msg: unknown) => void;
      open?: () => void;
      close?: () => void;
      /** An attempt failed; another one follows. */
      trouble?: (why: Trouble) => void;
    } = {},
  ) {
    this.pulse = setInterval(() => this.beat(), PING_MS);
    window.addEventListener("online", this.wake);
    document.addEventListener("visibilitychange", this.wake);
    void this.connect();
  }

  private async connect() {
    if (this.closed) return;
    const mine = ++this.attempt;
    const current = () => !this.closed && mine === this.attempt;
    const fail = (why: Trouble) => {
      if (!current()) return;
      this.trouble = why;
      this.on.trouble?.(why);
      this.lost();
    };
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => fail(this.peer?.open ? "no-path" : "broker"),
      this.retry ? ATTEMPT_MS : FIRST_MS,
    );

    this.peer?.destroy();
    this.peer = null;
    let peer: Peer | null;
    try {
      peer = await newPeer(current);
    } catch {
      return fail("library");
    }
    if (!peer) return;
    this.peer = peer;
    peer.on("error", (err) => {
      const type = (err as { type?: string }).type;
      if (type === "peer-unavailable") fail("no-table");
      // Once the devices talk to each other, the broker is no longer needed.
      else if (!this.conn?.open) fail(type === "webrtc" ? "no-path" : "broker");
    });
    peer.on("open", () => {
      if (!current() || this.conn) return;
      const conn = peer.connect(peerId(this.code), { reliable: true, serialization: "json" });
      if (!conn) return fail("broker");
      this.conn = conn;
      const joiner = new Joiner();
      conn.on("open", () => {
        if (!current()) return;
        clearTimeout(this.timer);
        this.retry = 0;
        this.trouble = null;
        this.heard = Date.now();
        this.on.open?.();
        for (const w of this.waiting.values()) post(conn, w.msg);
      });
      conn.on("data", (raw) => {
        if (!current()) return;
        this.heard = Date.now();
        const m = joiner.take(raw) as HostMessage | null;
        if (m) this.receive(m);
      });
      conn.on("close", () => fail("no-path"));
      conn.on("error", () => fail("no-path"));
    });
  }

  private receive(m: HostMessage) {
    if (m.t === "push") return this.on.message?.(m.msg);
    if (m.t !== "res") return;
    const w = this.waiting.get(m.id);
    if (!w) return;
    this.waiting.delete(m.id);
    if (m.ok) w.ok(m.data);
    else w.fail(new Error(m.error ?? "The host said no"));
  }

  private beat() {
    const conn = this.conn;
    if (!conn?.open) return;
    if (Date.now() - this.heard > SILENT_MS) return this.lost();
    conn.send({ t: "req", id: 0, path: "ping" } satisfies ClientMessage);
  }

  /** The phone was unlocked or is back online: find out now, not at the next beat. */
  private wake = () => {
    if (this.closed || document.visibilityState !== "visible") return;
    if (!this.conn?.open) {
      // Already trying: let it finish. Waiting to try: go now.
      if (!this.conn && !this.peer) void this.connect();
      return;
    }
    const mine = this.attempt;
    const asked = Date.now();
    this.heard = asked;
    this.beat();
    setTimeout(() => {
      if (!this.closed && mine === this.attempt && this.heard === asked) this.lost();
    }, 3500);
  };

  private lost() {
    if (this.closed) return;
    this.attempt++;
    this.conn = null;
    this.peer?.destroy();
    this.peer = null;
    // Something said or rolled may have arrived: sending it twice would play it twice.
    for (const [id, w] of this.waiting)
      if (!w.again) {
        this.waiting.delete(id);
        w.fail(new Error("The connection dropped just then. Try once more."));
      }
    this.on.close?.();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.connect(), Math.min(3000, 500 * 2 ** this.retry++));
  }

  /**
   * Asks the host; rejects if it does not answer in time. `again` marks a
   * request that does no harm when it arrives twice.
   */
  request<T>(path: string, body?: unknown, timeoutMs = 15000, again = false): Promise<T> {
    return new Promise<T>((ok, fail) => {
      const id = ++this.seq;
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        fail(
          new Error(
            this.trouble
              ? TROUBLE[this.trouble]
              : "The table did not answer. Is the game still open on the TV?",
          ),
        );
      }, timeoutMs);
      const msg: ClientMessage = { t: "req", id, path, body };
      this.waiting.set(id, {
        msg,
        again: again || !this.conn?.open,
        ok: (v) => (clearTimeout(timer), ok(v as T)),
        fail: (e) => (clearTimeout(timer), fail(e)),
      });
      if (this.conn?.open) post(this.conn, msg);
    });
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearInterval(this.pulse);
    window.removeEventListener("online", this.wake);
    document.removeEventListener("visibilitychange", this.wake);
    this.conn?.close();
    this.peer?.destroy();
  }
}

/** Links used while joining. One is kept for a while, so joining does not introduce itself anew at every step. */
interface Joining {
  link: PeerLink;
  users: number;
  idle?: ReturnType<typeof setTimeout>;
  trouble?: ((why: Trouble) => void) | undefined;
}
const joining = new Map<string, Joining>();

/** One request to a host (looking up a room code, joining). It must be safe to repeat. */
export async function askHost<T>(
  code: string,
  path: string,
  body?: unknown,
  onTrouble?: (why: Trouble) => void,
): Promise<T> {
  let j = joining.get(code);
  if (!j) {
    const link = new PeerLink(code, { trouble: (why) => joining.get(code)?.trouble?.(why) });
    joining.set(code, (j = { link, users: 0 }));
  }
  const mine = j;
  mine.trouble = onTrouble;
  clearTimeout(mine.idle);
  mine.users++;
  try {
    return await mine.link.request<T>(path, body, 25000, true);
  } finally {
    if (--mine.users === 0)
      mine.idle = setTimeout(() => {
        joining.delete(code);
        mine.link.close();
      }, 20000);
  }
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export function newRoomCode(): string {
  const a = new Uint32Array(4);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => CODE_ALPHABET[n % CODE_ALPHABET.length]).join("");
}
