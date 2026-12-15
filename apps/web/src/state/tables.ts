/**
 * Game tables in the browser. A table is either local (this device plays the
 * scripted DM, fully offline) or remote (a game server holds the log and runs
 * the AI Dungeon Master; this device sends actions and listens for events).
 * Both expose the same small client interface to the UI.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  applyCampaignEvent,
  deriveSheet,
  emptyCampaign,
  type CampaignState,
  type Character,
  type FaceSource,
  type GameEvent,
  type Ruleset,
} from "@dnd/rules-engine";
import { GameTable, MockDm, foldEvents, rollForRequest, type EventStore } from "@dnd/dm";
import { createPersistedStore } from "./persist";
import { playDice, recordingFaces } from "./dice-theatre";
import { characterStore, newId, packStore, settingsStore } from "./stores";
import { defaultRuleset } from "@dnd/content";

export interface TableMeta {
  id: string;
  name: string;
  createdAt: string;
  mode: "local" | "remote";
  heroIds: string[];
  /** Remote tables: server origin and room code. */
  server?: string;
  remoteId?: string;
  code?: string;
  /** The adventure book being played, if any. */
  bookId?: string;
  /** Phone as a controller: just your hero, the latest line and your actions. */
  controller?: boolean;
}

export const tableStore = createPersistedStore<TableMeta[]>("dd.tables.v1", []);

export interface TableSnapshot {
  events: GameEvent[];
  state: CampaignState;
  thinking: boolean;
  error: string | null;
  connected: boolean;
  /** Every hero at the table, including those played from other devices. */
  roster: Character[];
}

export interface TableClient {
  snapshot(): TableSnapshot;
  subscribe(fn: () => void): () => void;
  say(characterId: string, text: string, via: "voice" | "text"): Promise<void>;
  roll(requestId: string): Promise<void>;
  undo(eventId: string): Promise<void>;
  move(id: string, x: number, y: number, revealed: [number, number][]): Promise<void>;
  close(): void;
}

class LocalStore implements EventStore {
  constructor(private key: string) {}
  load(): GameEvent[] {
    try {
      return JSON.parse(localStorage.getItem(this.key) ?? "[]") as GameEvent[];
    } catch {
      return [];
    }
  }
  append(events: GameEvent[]) {
    const all = [...this.load(), ...events];
    try {
      localStorage.setItem(this.key, JSON.stringify(all));
    } catch {
      /* storage full: the session keeps going in memory */
    }
  }
}

const eventsKey = (id: string) => `dd.table.${id}.events`;

abstract class BaseClient implements TableClient {
  protected snap: TableSnapshot = {
    events: [],
    state: emptyCampaign(),
    thinking: false,
    error: null,
    connected: true,
    roster: [],
  };
  private listeners = new Set<() => void>();
  snapshot() {
    return this.snap;
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  protected set(patch: Partial<TableSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }
  abstract say(characterId: string, text: string, via: "voice" | "text"): Promise<void>;
  abstract roll(requestId: string): Promise<void>;
  abstract undo(eventId: string): Promise<void>;
  abstract move(id: string, x: number, y: number, revealed: [number, number][]): Promise<void>;
  close() {}
}

/** Built-in books and those inside packs imported in the Library. */
function bookFor(id: string) {
  return defaultRuleset(packStore.get()).campaigns[id];
}

function heroesFor(meta: TableMeta): Character[] {
  const all = characterStore.get();
  return meta.heroIds.flatMap((id) => all.filter((c) => c.id === id));
}

export class LocalClient extends BaseClient {
  private table: GameTable;
  constructor(
    private meta: TableMeta,
    private rules: Ruleset,
  ) {
    super();
    this.table = new GameTable({
      id: meta.id,
      rules,
      provider: new MockDm(),
      store: new LocalStore(eventsKey(meta.id)),
      sheets: () => heroesFor(meta).map((h) => deriveSheet(h, rules)),
      book: () => (meta.bookId ? bookFor(meta.bookId) : undefined),
    });
    this.table.subscribe(() => this.set({ events: this.table.events, state: this.table.state }));
    this.set({ roster: heroesFor(meta) });
    void this.table.load().then(() => {
      this.set({ events: this.table.events, state: this.table.state });
      return this.dm();
    });
  }
  private async dm() {
    this.set({ thinking: true });
    // A short beat so narration lands like a reply, not a reflex.
    await new Promise((r) => setTimeout(r, 700));
    try {
      await this.table.runDm();
    } catch (e) {
      this.set({ error: (e as Error).message });
    }
    this.set({ thinking: false });
  }
  async say(characterId: string, text: string, via: "voice" | "text") {
    await this.table.append([{ type: "player.said", actor: characterId, characterId, text, via }]);
    await this.dm();
  }
  async roll(requestId: string) {
    const p = this.table.state.pendingChecks[requestId];
    const hero = heroesFor(this.meta).find((h) => h.id === p?.characterId);
    if (!p || !hero) return;
    const rec = recordingFaces();
    const e = rollForRequest(
      this.table.state,
      requestId,
      deriveSheet(hero, this.rules),
      rec.source,
    );
    await playDice(rec.dice);
    if (e.length) await this.table.append(e);
    await this.dm();
  }
  async undo(eventId: string) {
    await this.table.undo(eventId);
  }
  async move(id: string, x: number, y: number, revealed: [number, number][]) {
    await this.table.append([
      { type: "token.moved", actor: id, tokenId: id, x, y },
      ...(revealed.length ? [{ type: "fog.revealed" as const, actor: id, cells: revealed }] : []),
    ]);
  }
}

export class RemoteClient extends BaseClient {
  private ws: WebSocket | null = null;
  private closed = false;
  private retry = 0;
  constructor(
    private meta: TableMeta,
    private rules: Ruleset,
  ) {
    super();
    this.connect();
  }
  private get base() {
    return `${this.meta.server}/api/campaigns/${this.meta.remoteId}`;
  }
  private connect() {
    const url = `${this.meta.server!.replace(/^http/, "ws")}/ws?campaign=${this.meta.remoteId}`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.set({ connected: true, error: null });
    };
    ws.onmessage = (m) => {
      const msg = JSON.parse(String(m.data)) as
        | { type: "snapshot"; events: GameEvent[]; busy: boolean; meta: { heroes: Character[] } }
        | { type: "meta"; meta: { heroes: Character[] } }
        | { type: "events"; events: GameEvent[] }
        | { type: "dm"; thinking: boolean }
        | { type: "error"; message: string };
      if (msg.type === "snapshot")
        this.set({
          events: msg.events,
          state: foldEvents(msg.events, this.meta.id),
          thinking: msg.busy,
          roster: msg.meta.heroes,
        });
      else if (msg.type === "meta") this.set({ roster: msg.meta.heroes });
      else if (msg.type === "events") {
        const events = [...this.snap.events, ...msg.events];
        const state = msg.events.some((e) => e.type === "event.undone")
          ? foldEvents(events, this.meta.id)
          : msg.events.reduce(applyCampaignEvent, this.snap.state);
        this.set({ events, state });
      } else if (msg.type === "dm") this.set({ thinking: msg.thinking });
      else if (msg.type === "error") this.set({ error: msg.message });
    };
    ws.onclose = () => {
      if (this.closed) return;
      this.set({ connected: false });
      const wait = Math.min(15000, 500 * 2 ** this.retry++);
      setTimeout(() => !this.closed && this.connect(), wait);
    };
  }
  private async post(path: string, body: unknown) {
    const res = await fetch(`${this.base}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      this.set({ error: err.error ?? `Server said ${res.status}` });
    }
  }
  async say(characterId: string, text: string, via: "voice" | "text") {
    await this.post("say", { characterId, text, via });
  }
  async roll(requestId: string) {
    const p = this.snap.state.pendingChecks[requestId];
    const hero = heroesFor(this.meta).find((h) => h.id === p?.characterId);
    if (!p) return;
    // Roll here, where the player can see the dice; the server replays the same faces.
    const rec = recordingFaces();
    if (hero) rollForRequest(this.snap.state, requestId, deriveSheet(hero, this.rules), rec.source);
    await playDice(rec.dice);
    await this.post("roll", { requestId, ...(rec.faces.length ? { faces: rec.faces } : {}) });
  }
  async undo(eventId: string) {
    await this.post("undo", { eventId });
  }
  async move(id: string, x: number, y: number, revealed: [number, number][]) {
    await this.post("move", { id, x, y, revealed });
  }
  override close() {
    this.closed = true;
    this.ws?.close();
  }
}

export function useTableClient(meta: TableMeta | undefined, rules: Ruleset): TableClient | null {
  const client = useMemo(
    () =>
      meta
        ? meta.mode === "remote"
          ? new RemoteClient(meta, rules)
          : new LocalClient(meta, rules)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta?.id, rules],
  );
  useEffect(() => () => client?.close(), [client]);
  return client;
}

const EMPTY: TableSnapshot = {
  events: [],
  state: emptyCampaign(),
  thinking: false,
  error: null,
  connected: false,
  roster: [],
};

export function useSnapshot(client: TableClient | null): TableSnapshot {
  return useSyncExternalStore(
    (fn) => client?.subscribe(fn) ?? (() => {}),
    () => client?.snapshot() ?? EMPTY,
    () => EMPTY,
  );
}

/** The server this page can reach: the configured one, or the page's own origin when the server hosts the app. */
export interface ServerInfo {
  url: string | null;
  dm: string | null;
  push: boolean;
  /** Name of the server's premium narration voice, if it has one. */
  tts: string | null;
  /** False until the search for a server has finished. */
  checked: boolean;
}

export function useGameServer(): ServerInfo {
  const { serverUrl } = settingsStore.use();
  const [found, setFound] = useState<ServerInfo>({
    url: null,
    dm: null,
    push: false,
    tts: null,
    checked: false,
  });
  useEffect(() => {
    const candidates = [
      serverUrl,
      import.meta.env.MODE !== "portable" && location.protocol.startsWith("http")
        ? location.origin
        : null,
    ].filter((x): x is string => Boolean(x));
    let live = true;
    (async () => {
      for (const c of candidates) {
        try {
          const res = await fetch(`${c.replace(/\/$/, "")}/api/health`, {
            signal: AbortSignal.timeout(2500),
          });
          if (res.ok) {
            const j = (await res.json()) as { dm: string; push?: boolean; tts?: string | null };
            if (live)
              setFound({
                url: c.replace(/\/$/, ""),
                dm: j.dm,
                push: Boolean(j.push),
                tts: j.tts ?? null,
                checked: true,
              });
            return;
          }
        } catch {
          /* not reachable: try the next */
        }
      }
      if (live) setFound((f) => ({ ...f, checked: true }));
    })();
    return () => {
      live = false;
    };
  }, [serverUrl]);
  return found;
}

export async function createTable(opts: {
  name: string;
  premise: string;
  bookId?: string;
  heroes: Character[];
  server: string | null;
  packs: unknown[];
  rules: Ruleset;
}): Promise<TableMeta> {
  const base = {
    name: opts.name,
    createdAt: new Date().toISOString(),
    heroIds: opts.heroes.map((h) => h.id),
    ...(opts.bookId ? { bookId: opts.bookId } : {}),
  };
  let meta: TableMeta;
  if (opts.server) {
    const res = await fetch(`${opts.server}/api/campaigns`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: opts.name,
        premise: opts.premise,
        ...(opts.bookId ? { bookId: opts.bookId } : {}),
        heroes: opts.heroes,
        packs: opts.packs,
      }),
    });
    if (!res.ok)
      throw new Error(
        ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Server error",
      );
    const { id, code } = (await res.json()) as { id: string; code: string };
    meta = { ...base, id: newId("table"), mode: "remote", server: opts.server, remoteId: id, code };
  } else {
    meta = { ...base, id: newId("table"), mode: "local" };
    const store = new LocalStore(eventsKey(meta.id));
    const stamp = (e: object, i: number) =>
      ({ ...e, id: `${meta.id}-boot-${i}`, at: base.createdAt }) as GameEvent;
    store.append(
      [
        {
          type: "campaign.created",
          actor: "system",
          name: opts.name,
          seed: Math.floor(Math.random() * 2 ** 31),
          premise: opts.premise,
          ...(opts.bookId ? { bookId: opts.bookId } : {}),
        },
        ...opts.heroes.map((h) => {
          const sheet = deriveSheet(h, opts.rules);
          return {
            type: "party.joined",
            actor: "system",
            characterId: h.id,
            name: h.name,
            maxHp: sheet.maxHp,
            ac: sheet.armorClass.value,
            level: h.level,
            passivePerception: sheet.passivePerception,
          };
        }),
      ].map(stamp),
    );
  }
  tableStore.set((all) => [meta, ...all]);
  return meta;
}

export function setController(id: string, on: boolean) {
  tableStore.set((all) => all.map((t) => (t.id === id ? { ...t, controller: on } : t)));
}

export function deleteTable(id: string) {
  tableStore.set((all) => all.filter((t) => t.id !== id));
  localStorage.removeItem(eventsKey(id));
}

export interface RemoteTableInfo {
  id: string;
  name: string;
  code: string;
  heroes: { id: string; name: string }[];
}

/** Looks up a room code on the game server. */
export async function lookupCode(server: string, code: string): Promise<RemoteTableInfo> {
  const res = await fetch(`${server}/api/join/${encodeURIComponent(code.trim().toUpperCase())}`);
  if (!res.ok)
    throw new Error(
      ((await res.json().catch(() => ({}))) as { error?: string }).error ??
        "That room code was not found",
    );
  return (await res.json()) as RemoteTableInfo;
}

/** The seat this device already holds at a remote table, if any. */
export function seatFor(server: string, remoteId: string): TableMeta | undefined {
  return tableStore.get().find((t) => t.server === server && t.remoteId === remoteId);
}

/** Brings this device's heroes to a table on the game server, and remembers the seat. */
export async function joinTable(
  server: string,
  info: RemoteTableInfo,
  heroes: Character[],
): Promise<TableMeta> {
  for (const h of heroes) {
    const res = await fetch(`${server}/api/campaigns/${info.id}/heroes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ character: h }),
    });
    if (!res.ok)
      throw new Error(
        ((await res.json().catch(() => ({}))) as { error?: string }).error ??
          `Could not seat ${h.name}`,
      );
  }
  const existing = seatFor(server, info.id);
  const heroIds = [...new Set([...(existing?.heroIds ?? []), ...heroes.map((h) => h.id)])];
  const meta: TableMeta = existing
    ? { ...existing, heroIds }
    : {
        id: newId("table"),
        name: info.name,
        createdAt: new Date().toISOString(),
        mode: "remote",
        heroIds,
        server,
        remoteId: info.id,
        code: info.code,
        controller: true,
      };
  tableStore.set((all) => [meta, ...all.filter((t) => t.id !== meta.id)]);
  return meta;
}

/** A watch-only view of a remote table, for the TV. Not saved. */
export function spectatorMeta(server: string, info: RemoteTableInfo): TableMeta {
  return {
    id: `tv-${info.id}`,
    name: info.name,
    createdAt: new Date().toISOString(),
    mode: "remote",
    heroIds: [],
    server,
    remoteId: info.id,
    code: info.code,
  };
}

/**
 * The address phones open to join: the game server's own page, straight to
 * the room. A server reached as "localhost" is swapped for its network address.
 */
export function useJoinUrl(meta: TableMeta | undefined): string | null {
  const server = meta?.server;
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => {
    if (!server) return;
    setOrigin(server);
    if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(server)) return;
    let live = true;
    fetch(`${server}/api/health`)
      .then((r) => r.json() as Promise<{ lan?: string[] }>)
      .then((j) => {
        if (live && j.lan?.[0]) setOrigin(j.lan[0]);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [server]);
  return origin && meta?.code ? `${origin}/#/join/${meta.code}` : null;
}
