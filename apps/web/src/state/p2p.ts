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

async function newPeer(id?: string): Promise<Peer> {
  const { Peer } = await import("peerjs");
  return id ? new Peer(id, options()) : new Peer(options());
}

export type HostMessage =
  | { t: "res"; id: number; ok: boolean; data?: unknown; error?: string }
  | { t: "push"; msg: unknown };

type ClientMessage = { t: "req"; id: number; path: string; body?: unknown };

export type Handler = (path: string, body: unknown) => Promise<unknown>;

/** The host side: listens under the room code and answers requests. */
export class PeerHost {
  private peer: Peer | null = null;
  private conns = new Set<DataConnection>();
  private closed = false;
  private retry = 0;
  status: "starting" | "open" | "taken" | "offline" = "starting";
  onStatus?: (s: PeerHost["status"]) => void;

  constructor(
    private code: string,
    private handle: Handler,
    /** What a phone receives as soon as it connects. */
    private hello: () => unknown,
  ) {
    void this.start();
  }

  private setStatus(s: PeerHost["status"]) {
    this.status = s;
    console.info(`[table host] ${s}`);
    this.onStatus?.(s);
  }

  private async start() {
    if (this.closed) return;
    const peer = await newPeer(peerId(this.code));
    // Closed while the library loaded: don't leave a host nobody can see.
    if (this.closed) return peer.destroy();
    this.peer = peer;
    peer.on("open", () => {
      this.retry = 0;
      this.setStatus("open");
    });
    peer.on("connection", (conn) => {
      conn.on("open", () => {
        this.conns.add(conn);
        conn.send({ t: "push", msg: this.hello() } satisfies HostMessage);
      });
      conn.on("data", (raw) => void this.answer(conn, raw as ClientMessage));
      conn.on("close", () => this.conns.delete(conn));
      conn.on("error", () => this.conns.delete(conn));
    });
    peer.on("disconnected", () => {
      // Lost the broker; phones already connected keep playing. Rejoin it for new ones.
      if (!this.closed && !peer.destroyed) peer.reconnect();
    });
    peer.on("error", (err) => {
      const type = (err as { type?: string }).type;
      if (type === "unavailable-id") {
        // Often our own earlier tab or a reload the broker has not let go of yet.
        if (this.retry < 6) {
          peer.destroy();
          setTimeout(() => void this.start(), 1500 * ++this.retry);
          return;
        }
        return this.setStatus("taken");
      }
      if (type === "peer-unavailable") return;
      this.setStatus("offline");
      if (type === "network" || type === "server-error" || type === "socket-error") {
        peer.destroy();
        setTimeout(() => void this.start(), Math.min(20000, 1000 * 2 ** this.retry++));
      }
    });
  }

  private async answer(conn: DataConnection, m: ClientMessage) {
    if (!m || m.t !== "req") return;
    try {
      const data = await this.handle(m.path, m.body);
      conn.send({ t: "res", id: m.id, ok: true, data } satisfies HostMessage);
    } catch (e) {
      conn.send({
        t: "res",
        id: m.id,
        ok: false,
        error: (e as Error).message,
      } satisfies HostMessage);
    }
  }

  /** Sends a message to every connected phone. */
  broadcast(msg: unknown) {
    for (const c of this.conns) if (c.open) c.send({ t: "push", msg } satisfies HostMessage);
  }

  get players() {
    return this.conns.size;
  }

  close() {
    this.closed = true;
    for (const c of this.conns) c.close();
    this.peer?.destroy();
  }
}

/** The phone side: one connection to a host, with requests and pushed messages. */
export class PeerLink {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private seq = 0;
  private waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();
  private closed = false;
  private retry = 0;
  private ready: Promise<void>;
  private resolveReady!: () => void;

  constructor(
    private code: string,
    private on: {
      message?: (msg: unknown) => void;
      open?: () => void;
      close?: () => void;
    } = {},
  ) {
    this.ready = new Promise((r) => (this.resolveReady = r));
    void this.connect();
  }

  private async connect() {
    if (this.closed) return;
    if (!this.peer || this.peer.destroyed) {
      const peer = await newPeer();
      if (this.closed) return peer.destroy();
      this.peer = peer;
      await new Promise<void>((resolve) => {
        this.peer!.on("open", () => resolve());
        this.peer!.on("error", () => resolve());
      });
      this.peer.on("error", (err) => {
        if ((err as { type?: string }).type === "peer-unavailable") this.lost();
      });
    }
    if (this.closed) return;
    // No broker (offline, or blocked): try again shortly.
    const conn = this.peer.open
      ? this.peer.connect(peerId(this.code), { reliable: true, serialization: "json" })
      : undefined;
    if (!conn) {
      this.peer.destroy();
      return this.lost();
    }
    this.conn = conn;
    conn.on("open", () => {
      this.retry = 0;
      this.resolveReady();
      this.on.open?.();
    });
    conn.on("data", (raw) => {
      const m = raw as HostMessage;
      if (m.t === "push") this.on.message?.(m.msg);
      else if (m.t === "res") {
        const w = this.waiting.get(m.id);
        if (!w) return;
        this.waiting.delete(m.id);
        if (m.ok) w.ok(m.data);
        else w.fail(new Error(m.error ?? "The host said no"));
      }
    });
    conn.on("close", () => this.lost());
    conn.on("error", () => this.lost());
  }

  private lost() {
    if (this.closed) return;
    this.conn = null;
    this.ready = new Promise((r) => (this.resolveReady = r));
    this.on.close?.();
    setTimeout(() => void this.connect(), Math.min(15000, 700 * 2 ** this.retry++));
  }

  /** Asks the host; rejects if it does not answer in time. */
  async request<T>(path: string, body?: unknown, timeoutMs = 15000): Promise<T> {
    const wait = new Promise<never>((_, fail) =>
      setTimeout(
        () => fail(new Error("The table's host did not answer. Is it still open on the TV?")),
        timeoutMs,
      ),
    );
    await Promise.race([this.ready, wait]);
    const id = ++this.seq;
    const answer = new Promise<T>((ok, fail) =>
      this.waiting.set(id, { ok: ok as (v: unknown) => void, fail }),
    );
    this.conn!.send({ t: "req", id, path, body } satisfies ClientMessage);
    return Promise.race([answer, wait]);
  }

  close() {
    this.closed = true;
    this.conn?.close();
    this.peer?.destroy();
  }
}

/** One request to a host, on a short-lived link (looking up a room code, joining). */
export async function askHost<T>(code: string, path: string, body?: unknown): Promise<T> {
  const link = new PeerLink(code);
  try {
    return await link.request<T>(path, body, 12000);
  } finally {
    link.close();
  }
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export function newRoomCode(): string {
  const a = new Uint32Array(4);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => CODE_ALPHABET[n % CODE_ALPHABET.length]).join("");
}
