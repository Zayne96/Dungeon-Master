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
  type FaceSource,
  type GameEvent,
  type Ruleset,
} from "@dnd/rules-engine";
import {
  GameTable,
  MockDm,
  foldEvents,
  parseAction,
  parsePartyMove,
  replayFaces,
  resolveHeroAction,
  rollForRequest,
  type DmProvider,
  type EventStore,
  type HeroAction,
  type PartyMove,
} from "@dnd/dm";
import { PEER, PeerHost, PeerLink, TROUBLE, askHost, newRoomCode, type Trouble } from "./p2p";
import { idbDelete, idbGet, idbSet } from "./idb";
import { playDice, recordingFaces } from "./dice-theatre";
import {
  characterStore,
  claudeKeyStore,
  newId,
  packStore,
  saveCharacter,
  settingsStore,
  pace,
  tableStore,
  type TableMeta,
} from "./stores";
import { defaultRuleset } from "@dnd/content";

export { tableStore, type TableMeta };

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
  say(characterId: string, text: string, via: "voice" | "text", pointId?: string): Promise<void>;
  /** A hero's action by the rules. Resolves to why it can't be done, or null when it is done. */
  act(characterId: string, action: HeroAction): Promise<string | null>;
  roll(requestId: string): Promise<void>;
  undo(eventId: string): Promise<void>;
  /** Walks a hero somewhere. Resolves to why not, or null. */
  move(id: string, x: number, y: number): Promise<string | null>;
  /** Something the players settle among themselves. Resolves to why not, or null. */
  party(move: PartyMove): Promise<string | null>;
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
  abstract say(
    characterId: string,
    text: string,
    via: "voice" | "text",
    pointId?: string,
  ): Promise<void>;
  protected abstract send(id: string, action: HeroAction, faces: number[]): Promise<string | null>;
  protected abstract readonly rules: Ruleset;
  async act(characterId: string, action: HeroAction): Promise<string | null> {
    // Settle it here first: that says which dice to throw, and refuses at once
    // what the rules don't allow. The host then replays the same faces.
    const rec = recordingFaces();
    try {
      resolveHeroAction(
        {
          state: this.snap.state,
          sheets: this.snap.roster.flatMap((h) => {
            try {
              return [deriveSheet(h, this.rules)];
            } catch {
              return []; // built from a pack this device lacks
            }
          }),
          rules: this.rules,
        },
        characterId,
        action,
        rec.source,
      );
    } catch (e) {
      return (e as Error).message;
    }
    await playDice(rec.dice);
    return this.send(characterId, action, rec.faces);
  }
  abstract roll(requestId: string): Promise<void>;
  abstract undo(eventId: string): Promise<void>;
  abstract move(id: string, x: number, y: number): Promise<string | null>;
  abstract party(move: PartyMove): Promise<string | null>;
  close() {}
}

/** Can the DM of games this device runs improvise, or only follow the book? */
export const hasClaude = () => Boolean(claudeKeyStore.get().key);

/** The Dungeon Master for games this device runs: Claude with the owner's key, else the script. */
function dmFor(onTrouble: (message: string) => void): DmProvider {
  const { key } = claudeKeyStore.get();
  const script = new MockDm();
  if (!key) return script;
  let claude: Promise<DmProvider> | null = null;
  return {
    name: "claude",
    async takeTurn(input, signal) {
      try {
        claude ??= import("@dnd/dm/anthropic").then(
          // A table is waiting: quick replies matter more than deep ones.
          (m) => new m.ClaudeDm({ browserKey: key, effort: "low" }),
        );
        return await (await claude).takeTurn(input, signal);
      } catch (e) {
        const status = (e as { status?: number }).status;
        onTrouble(
          status === 401
            ? "Your Claude API key was refused. Check it in the Library."
            : "Claude didn't answer, so the scripted DM took this turn.",
        );
        // The script knows the book; without one it can only ask for another go.
        if (input.book || !input.state.scene) return script.takeTurn(input);
        return {
          narration: "The Dungeon Master loses the thread for a moment. Try that again.",
          speaker: "Narrator",
          mood: "calm",
          actions: [],
          suggestions: [],
        };
      }
    },
  };
}

/** Built-in books and those inside packs imported in the Library. */
function bookFor(id: string) {
  return defaultRuleset(packStore.get()).campaigns[id];
}

function heroesFor(meta: TableMeta): Character[] {
  const all = characterStore.get();
  return meta.heroIds.flatMap((id) => all.filter((c) => c.id === id));
}

/** Long enough to follow each foe's blow, short enough not to wait for it. */
const FOE_BEAT = 1700;
/** How long a player has to step in front of a blow. */
export const REACT_WAIT = 9000;

const why = async (p: Promise<unknown>): Promise<string | null> => {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

export class LocalClient extends BaseClient {
  protected table: GameTable;
  constructor(
    protected meta: TableMeta,
    protected readonly rules: Ruleset,
  ) {
    super();
    this.table = new GameTable({
      id: meta.id,
      rules,
      provider: dmFor((error) => this.set({ error })),
      store: new LocalStore(eventsKey(meta.id)),
      sheets: () => this.heroes().map((h) => deriveSheet(h, rules)),
      book: () => (meta.bookId ? bookFor(meta.bookId) : undefined),
      beat: () => Math.max(120, FOE_BEAT / pace()),
      reactionWait: REACT_WAIT,
      onThinking: (thinking) => this.onThinking(thinking),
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
  protected onThinking(thinking: boolean) {
    this.set({ thinking });
  }
  protected async dm() {
    try {
      await this.table.runDm();
    } catch (e) {
      this.set({ error: (e as Error).message });
    }
  }
  async say(characterId: string, text: string, via: "voice" | "text", pointId?: string) {
    await this.table.say(characterId, text, via, pointId, false, this.meta.heroIds);
    void this.dm();
  }
  async party(move: PartyMove) {
    const no = await why(this.table.party(move, false));
    if (!no) void this.dm();
    return no;
  }
  protected async send(id: string, action: HeroAction, faces: number[]) {
    const no = await why(this.table.act(id, action, faces, false));
    if (!no) void this.dm();
    return no;
  }
  async move(id: string, x: number, y: number) {
    const no = await why(this.table.move(id, x, y, false));
    if (!no) void this.dm();
    return no;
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
    // Rolled twice in a hurry: the first one counts
    if (e.length && this.table.state.pendingChecks[requestId]) await this.table.append(e);
    void this.dm();
  }
  async undo(eventId: string) {
    await this.table.undo(eventId);
  }
  override close() {
    this.table.close();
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
            ? "This room code is still in use, perhaps by another tab on this computer. Close that tab. This page keeps trying."
            : st === "offline"
              ? "New phones can't join right now (no internet?). Anyone already here can keep playing. Retrying…"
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
  protected override onThinking(thinking: boolean) {
    super.onThinking(thinking);
    this.host?.broadcast({ type: "dm", thinking });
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
        await this.table.say(
          id,
          String(b.text ?? "").slice(0, 4000),
          b.via === "voice" ? "voice" : "text",
          b.pointId ? String(b.pointId).slice(0, 200) : undefined,
          false,
          Array.isArray(b.speaksFor) ? b.speaksFor.map(String).slice(0, 8) : [],
        );
        void this.dm();
        return { ok: true };
      }
      case "party": {
        const no = await this.party(parsePartyMove(b.move));
        if (no) throw new Error(no);
        return { ok: true };
      }
      case "act": {
        const faces = Array.isArray(b.faces) ? (b.faces as number[]).slice(0, 60) : [];
        const no = await this.send(String(b.characterId ?? ""), parseAction(b.action), faces);
        if (no) throw new Error(no);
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
          faces.length ? replayFaces(faces) : Math.random,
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
        const no = await this.move(id, Number(b.x), Number(b.y));
        if (no) throw new Error(no);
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
    super.close();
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
    protected readonly rules: Ruleset,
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
        open: () => {
          this.retry = 0;
          this.set({ connected: true, error: null });
        },
        close: () => this.set({ connected: false }),
        // One failed try is a blip; after that the player should know what to do.
        trouble: (why) => {
          if (++this.retry < 2) return;
          const been = this.snap.events.length > 0 && (why === "no-table" || why === "no-path");
          this.set({
            error: been
              ? "Lost touch with the table. Is the game still open on the TV? Reconnecting…"
              : TROUBLE[why],
          });
        },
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
  /** Sends a request; resolves to what went wrong, or null. */
  private async ask(path: string, body: unknown): Promise<string | null> {
    if (this.link) return why(this.link.request(path, body));
    try {
      const res = await fetch(`${this.base}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) return null;
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      return err.error ?? `Server said ${res.status}`;
    } catch {
      return "The table can't be reached right now.";
    }
  }
  private async post(path: string, body: unknown) {
    const error = await this.ask(path, body);
    if (error) this.set({ error });
  }
  async say(characterId: string, text: string, via: "voice" | "text", pointId?: string) {
    await this.post("say", {
      characterId,
      text,
      via,
      speaksFor: this.meta.heroIds,
      ...(pointId ? { pointId } : {}),
    });
  }
  party(move: PartyMove) {
    return this.ask("party", { move });
  }
  protected send(characterId: string, action: HeroAction, faces: number[]) {
    return this.ask("act", { characterId, action, faces });
  }
  move(id: string, x: number, y: number) {
    return this.ask("move", { id, x, y });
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
  override close() {
    this.closed = true;
    this.ws?.close();
    this.link?.close();
  }
}

interface Shared {
  client: TableClient;
  rules: Ruleset;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
}
/**
 * One client per table on this device, however many screens show it. Two
 * hosts for one table would fight over its room code, and phones could end up
 * talking to the one nobody is looking at.
 */
const clients = new Map<string, Shared>();

function letGo(id: string, shared: Shared, wait: number) {
  clearTimeout(shared.timer);
  shared.timer = setTimeout(() => {
    if (shared.users > 0) return;
    shared.client.close();
    if (clients.get(id) === shared) clients.delete(id);
  }, wait);
}

function sharedClient(meta: TableMeta, rules: Ruleset): Shared {
  const old = clients.get(meta.id);
  if (old?.rules === rules) return old;
  old?.client.close();
  const client =
    meta.mode === "remote"
      ? new RemoteClient(meta, rules)
      : meta.mode === "host"
        ? new HostClient(meta, rules)
        : new LocalClient(meta, rules);
  const shared: Shared = { client, rules, users: 0 };
  clients.set(meta.id, shared);
  // A render that never reaches the screen must not leave a client running.
  letGo(meta.id, shared, 20_000);
  return shared;
}

export function useTableClient(meta: TableMeta | undefined, rules: Ruleset): TableClient | null {
  const shared = useMemo(
    () => (meta ? sharedClient(meta, rules) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta?.id, rules],
  );
  const id = meta?.id;
  useEffect(() => {
    if (!shared || !id) return;
    shared.users++;
    clearTimeout(shared.timer);
    return () => {
      shared.users--;
      // Moving between the TV view and the table keeps the phones connected.
      letGo(id, shared, 800);
    };
  }, [shared, id]);
  return shared?.client ?? null;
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
        gather: true,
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
          // Friends are still finding their phones: the story waits for them
          ...(meta.mode === "host" ? { gather: true } : {}),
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
export async function lookupCode(
  server: string,
  code: string,
  onTrouble?: (why: Trouble) => void,
): Promise<RemoteTableInfo> {
  if (server === PEER)
    return askHost<RemoteTableInfo>(code.trim().toUpperCase(), "info", undefined, onTrouble);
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
