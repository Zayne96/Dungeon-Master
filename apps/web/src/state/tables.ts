/**
 * Game tables in the browser. A table is local (this device plays the
 * scripted DM, fully offline), hosted (the same, and phones connect to this
 * device directly by room code), or remote (a game server, or a host device,
 * holds the log; this device sends actions and listens for events).
 * Both expose the same small client interface to the UI.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  applyCampaignEvent,
  deriveSheet,
  emptyCampaign,
  type CampaignState,
  type Character,
  fixedFaces,
  type FaceSource,
  type GameEvent,
  type Ruleset,
} from "@dnd/rules-engine";
import { GameTable, MockDm, foldEvents, rollForRequest, type EventStore } from "@dnd/dm";
import { createPersistedStore } from "./persist";
import { PEER, PeerHost, PeerLink, askHost, newRoomCode } from "./p2p";
import { idbDelete, idbGet, idbSet } from "./idb";
import { playDice, recordingFaces } from "./dice-theatre";
import { characterStore, newId, packStore, saveCharacter, settingsStore } from "./stores";
import { defaultRuleset } from "@dnd/content";

export interface TableMeta {
  id: string;
  name: string;
  createdAt: string;
  mode: "local" | "host" | "remote";
  heroIds: string[];
  /** Remote tables: server origin (or PEER for a host device) and room code. */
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

/** A table's event log, in IndexedDB (older logs move over from localStorage). */
class LocalStore implements EventStore {
  private cache: GameEvent[] | null = null;
  private saving = Promise.resolve();
  constructor(private key: string) {}
  async load(): Promise<GameEvent[]> {
    if (this.cache) return this.cache;
    let events = await idbGet<GameEvent[]>(this.key);
    if (!events) {
      try {
        events = JSON.parse(localStorage.getItem(this.key) ?? "[]") as GameEvent[];
      } catch {
        events = [];
      }
      if (events.length && (await idbSet(this.key, events))) localStorage.removeItem(this.key);
    }
    this.cache = events;
    return events;
  }
  async append(events: GameEvent[]) {
    const all = [...(await this.load()), ...events];
    this.cache = all;
    this.saving = this.saving.then(() => idbSet(this.key, all).then(() => undefined));
    await this.saving;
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
  protected table: GameTable;
  constructor(
    protected meta: TableMeta,
    protected rules: Ruleset,
  ) {
    super();
    this.table = new GameTable({
      id: meta.id,
      rules,
      provider: new MockDm(),
      store: new LocalStore(eventsKey(meta.id)),
      sheets: () => this.heroes().map((h) => deriveSheet(h, rules)),
      book: () => (meta.bookId ? bookFor(meta.bookId) : undefined),
    });
    this.table.subscribe(() => this.set({ events: this.table.events, state: this.table.state }));
    this.set({ roster: this.heroes() });
    void this.table.load().then(() => {
      this.set({ events: this.table.events, state: this.table.state });
      return this.dm();
    });
  }
  /** Everyone this device runs the table for. */
  protected heroes(): Character[] {
    return heroesFor(this.meta);
  }
  protected async dm() {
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
    const hero = this.heroes().find((h) => h.id === p?.characterId);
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

/** Ids of heroes that joined a hosted table from other devices; the heroes live in the closet. */
const guestsKey = (id: string) => `dd.table.${id}.guests`;
function guestIds(id: string): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(guestsKey(id)) ?? "[]") as unknown[];
    // Older saves kept whole heroes here: move them into the closet.
    const ids = raw.map((g) => {
      if (typeof g === "string") return g;
      saveCharacter(g as Character);
      return (g as Character).id;
    });
    if (raw.some((g) => typeof g !== "string")) setGuestIds(id, ids);
    return ids;
  } catch {
    return [];
  }
}
function setGuestIds(id: string, ids: string[]) {
  localStorage.setItem(guestsKey(id), JSON.stringify([...new Set(ids)]));
}

/**
 * A table this device hosts for phones: the game runs here, as on a local
 * table, and phones that join with the room code play their heroes through it.
 * It lasts while this page is open.
 */
export class HostClient extends LocalClient {
  private host: PeerHost;
  private sent = 0;
  constructor(meta: TableMeta, rules: Ruleset) {
    super(meta, rules);
    this.sent = this.table.events.length;
    this.host = new PeerHost(
      meta.code!,
      (path, body) => this.answer(path, body),
      () => ({
        type: "snapshot",
        events: this.table.events,
        busy: this.snap.thinking,
        meta: { heroes: this.heroes() },
      }),
    );
    this.host.onStatus = (st) =>
      this.set({
        connected: st === "open" || st === "starting",
        error:
          st === "taken"
            ? "Another table is using this room code. Start a new table to get a fresh code."
            : st === "offline"
              ? "Phones can't reach this table right now (no internet?). Retrying…"
              : null,
      });
    this.host.onStatus(this.host.status);
    this.table.subscribe(() => {
      const events = this.table.events;
      if (events.length < this.sent) this.host.broadcast(this.hello());
      else if (events.length > this.sent)
        this.host.broadcast({ type: "events", events: events.slice(this.sent) });
      this.sent = events.length;
    });
  }
  private hello() {
    return {
      type: "snapshot",
      events: this.table.events,
      busy: this.snap.thinking,
      meta: { heroes: this.heroes() },
    };
  }
  protected override heroes(): Character[] {
    const mine = heroesFor(this.meta);
    const ids = guestIds(this.meta.id);
    const guests = characterStore
      .get()
      .filter((c) => ids.includes(c.id) && !mine.some((m) => m.id === c.id));
    return [...mine, ...guests];
  }
  protected override async dm() {
    this.host?.broadcast({ type: "dm", thinking: true });
    await super.dm();
    this.host?.broadcast({ type: "dm", thinking: false });
  }
  private async answer(path: string, body: unknown): Promise<unknown> {
    const b = (body ?? {}) as Record<string, unknown>;
    const state = this.table.state;
    switch (path) {
      case "info":
        return {
          id: this.meta.id,
          name: this.meta.name,
          code: this.meta.code,
          heroes: this.heroes().map((h) => ({ id: h.id, name: h.name })),
          closet: characterStore.get(),
        };
      case "closet": {
        // A phone shares its heroes, so anyone at the table can pick them later.
        const list = Array.isArray(b.characters) ? (b.characters as Character[]) : [];
        for (const c of list.slice(0, 50)) {
          if (!c?.id || !c.name) continue;
          try {
            deriveSheet(c, this.rules);
            saveCharacter(c);
          } catch {
            /* a hero built from a pack this computer lacks: skip it */
          }
        }
        return { closet: characterStore.get() };
      }
      case "heroes": {
        const c = b.character as Character;
        if (!c?.id || !c.name) throw new Error("No hero sent");
        const sheet = deriveSheet(c, this.rules); // throws on an unknown race or class
        // Every hero that sits at this table is kept in this computer's closet.
        saveCharacter(c);
        setGuestIds(this.meta.id, [...guestIds(this.meta.id), c.id]);
        this.set({ roster: this.heroes() });
        this.host.broadcast({ type: "meta", meta: { heroes: this.heroes() } });
        if (!state.party[c.id])
          await this.table.append([
            {
              type: "party.joined",
              actor: "system",
              characterId: c.id,
              name: c.name,
              maxHp: sheet.maxHp,
              ac: sheet.armorClass.value,
              level: c.level,
              passivePerception: sheet.passivePerception,
            },
          ]);
        return { ok: true };
      }
      case "say": {
        const id = String(b.characterId ?? "");
        if (!state.party[id]) throw new Error("That hero is not at this table");
        await this.table.append([
          {
            type: "player.said",
            actor: id,
            characterId: id,
            text: String(b.text ?? "").slice(0, 4000),
            via: b.via === "voice" ? "voice" : "text",
          },
        ]);
        void this.dm();
        return { ok: true };
      }
      case "roll": {
        const requestId = String(b.requestId ?? "");
        const p = state.pendingChecks[requestId];
        if (!p) throw new Error("That roll is no longer awaited");
        const hero = this.heroes().find((h) => h.id === p.characterId);
        if (!hero) throw new Error("Unknown hero");
        const faces = Array.isArray(b.faces) ? (b.faces as number[]).slice(0, 20) : [];
        const e = rollForRequest(
          state,
          requestId,
          deriveSheet(hero, this.rules),
          faces.length ? fixedFaces(...faces) : Math.random,
        );
        if (e.length) await this.table.append(e);
        void this.dm();
        return { ok: true };
      }
      case "undo":
        await this.table.undo(String(b.eventId ?? ""));
        return { ok: true };
      case "move": {
        const id = String(b.id ?? "");
        if (!state.party[id]) throw new Error("Only heroes move from here");
        const revealed = Array.isArray(b.revealed) ? (b.revealed as [number, number][]) : [];
        await this.move(id, Number(b.x), Number(b.y), revealed);
        return { ok: true };
      }
      case "dm":
        void this.dm();
        return { ok: true };
      default:
        throw new Error(`Unknown request: ${path}`);
    }
  }
  override close() {
    this.host.close();
  }
}

export class RemoteClient extends BaseClient {
  private ws: WebSocket | null = null;
  private link: PeerLink | null = null;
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
  private onMessage(
    msg:
      | { type: "snapshot"; events: GameEvent[]; busy: boolean; meta: { heroes: Character[] } }
      | { type: "meta"; meta: { heroes: Character[] } }
      | { type: "events"; events: GameEvent[] }
      | { type: "dm"; thinking: boolean }
      | { type: "error"; message: string },
  ) {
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
  }
  private connect() {
    if (this.meta.server === PEER) {
      this.link = new PeerLink(this.meta.code!, {
        open: () => this.set({ connected: true, error: null }),
        close: () => this.set({ connected: false }),
        message: (m) => this.onMessage(m as Parameters<RemoteClient["onMessage"]>[0]),
      });
      return;
    }
    const url = `${this.meta.server!.replace(/^http/, "ws")}/ws?campaign=${this.meta.remoteId}`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.set({ connected: true, error: null });
    };
    ws.onmessage = (m) => this.onMessage(JSON.parse(String(m.data)));
    ws.onclose = () => {
      if (this.closed) return;
      this.set({ connected: false });
      const wait = Math.min(15000, 500 * 2 ** this.retry++);
      setTimeout(() => !this.closed && this.connect(), wait);
    };
  }
  private async post(path: string, body: unknown) {
    if (this.link) {
      try {
        await this.link.request(path, body);
      } catch (e) {
        this.set({ error: (e as Error).message });
      }
      return;
    }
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
    this.link?.close();
  }
}

export function useTableClient(meta: TableMeta | undefined, rules: Ruleset): TableClient | null {
  const client = useMemo(
    () =>
      meta
        ? meta.mode === "remote"
          ? new RemoteClient(meta, rules)
          : meta.mode === "host"
            ? new HostClient(meta, rules)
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
      location.protocol.startsWith("http") ? location.origin : null,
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
  if (opts.server && opts.server !== PEER) {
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
    meta =
      opts.server === PEER
        ? { ...base, id: newId("table"), mode: "host", code: newRoomCode() }
        : { ...base, id: newId("table"), mode: "local" };
    const store = new LocalStore(eventsKey(meta.id));
    const stamp = (e: object, i: number) =>
      ({ ...e, id: `${meta.id}-boot-${i}`, at: base.createdAt }) as GameEvent;
    await store.append(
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
  void idbDelete(eventsKey(id));
  localStorage.removeItem(guestsKey(id));
}

export interface RemoteTableInfo {
  id: string;
  name: string;
  code: string;
  heroes: { id: string; name: string }[];
  /** A hosted table: every hero in the host's closet, to pick from. */
  closet?: Character[];
}

/** Shares this device's heroes with a hosted table's closet and returns the whole closet. */
export async function shareCloset(info: RemoteTableInfo, mine: Character[]): Promise<Character[]> {
  const r = await askHost<{ closet: Character[] }>(info.code, "closet", { characters: mine });
  return r.closet;
}

/** Looks up a room code on the game server. */
export async function lookupCode(server: string, code: string): Promise<RemoteTableInfo> {
  if (server === PEER) return askHost<RemoteTableInfo>(code.trim().toUpperCase(), "info");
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
    if (server === PEER) {
      await askHost(info.code, "heroes", { character: h });
      continue;
    }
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
  const server = meta?.mode === "host" ? null : meta?.server;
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
  if (meta?.mode === "host" && meta.code)
    return `${location.origin}${location.pathname}#/join/${meta.code}`;
  return origin && meta?.code ? `${origin}/#/join/${meta.code}` : null;
}
