/**
 * The game table: an append-only event log, the folded campaign state and the
 * loop that hands control to the Dungeon Master when it is the DM's move.
 * Runs the same way on the server (authoritative) and in the browser (offline
 * play and the preview build).
 */
import {
  applyCampaignEvent,
  currentTurn,
  emptyCampaign,
  isSkill,
  makeEventId,
  roll,
  rollD20,
  type Ability,
  type CampaignState,
  type CharacterSheet,
  type FaceSource,
  type GameEvent,
  type RollEvent,
  type Rng,
  type Ruleset,
} from "@dnd/rules-engine";
import { applyDmTurn, type AppliedTurn, type NewEvent } from "./apply.js";
import {
  autoStep,
  parseHeroAction,
  replayFaces,
  resolveHeroAction,
  resolveMove,
  NotAllowed,
  type HeroAction,
} from "./combat.js";
import { buildDmInput, eventsSinceDm, liveEvents, type BookBrief } from "./context.js";
import { leavesPlace, proposeLeaving, resolvePartyMove, type PartyMove } from "./party.js";
import type { DmProvider } from "./provider.js";

export interface EventStore {
  load(): GameEvent[] | Promise<GameEvent[]>;
  append(events: GameEvent[]): void | Promise<void>;
}

export class MemoryStore implements EventStore {
  constructor(public events: GameEvent[] = []) {}
  load() {
    return [...this.events];
  }
  append(events: GameEvent[]) {
    this.events.push(...events);
  }
}

export function foldEvents(events: GameEvent[], id = "campaign"): CampaignState {
  return liveEvents(events).reduce(applyCampaignEvent, emptyCampaign(id));
}

export function stamp(e: NewEvent, now = new Date()): GameEvent {
  return { ...e, id: makeEventId(), at: now.toISOString() } as GameEvent;
}

/**
 * Is it the DM's move? After a player speaks, once every requested roll is in,
 * and when a fight has just been decided. The blows themselves never wait on
 * the DM: `autoStep` settles those by the rules.
 */
export function dmShouldAct(state: CampaignState, events: GameEvent[]): boolean {
  if (state.gathering || state.reaction) return false;
  if (!state.scene) return true;
  if (Object.keys(state.pendingChecks).length) return false;
  const recent = eventsSinceDm(events);
  if (
    recent.some(
      (e) =>
        e.type === "player.said" ||
        (e.type === "combat.ended" && e.actor === "system") ||
        (e.type === "roll" && e.answers && !/^death/i.test(e.label)),
    )
  )
    return true;
  const party = Object.values(state.party);
  return Boolean(state.combat && party.length && !party.some((p) => p.hp.current > 0));
}

type PendingCheck = CampaignState["pendingChecks"][string];

/** What the hero adds to the d20 for a roll that is waiting. */
function modifierFor(p: PendingCheck, sheet: CharacterSheet): number {
  const ability = (p.ability ?? "str") as Ability;
  if (p.kind === "attack") {
    const best = [...sheet.attacks].sort((a, b) => b.attackBonus - a.attackBonus)[0];
    return best?.attackBonus ?? sheet.modifiers[ability] + sheet.proficiencyBonus;
  }
  if (p.kind === "save") return sheet.savingThrows[ability]?.modifier ?? sheet.modifiers[ability];
  if (p.skill && isSkill(p.skill)) return sheet.skills[p.skill].modifier;
  return sheet.modifiers[ability];
}

/** The chance of making a waiting check or save, in percent. Null when there is no target. */
export function chanceOf(p: PendingCheck, sheet: CharacterSheet): number | null {
  if (p.dc === undefined || (p.kind !== "check" && p.kind !== "save")) return null;
  const once = Math.max(0, Math.min(1, (21 - (p.dc - modifierFor(p, sheet))) / 20));
  const odds =
    p.mode === "advantage" ? 1 - (1 - once) ** 2 : p.mode === "disadvantage" ? once ** 2 : once;
  return Math.round(odds * 100);
}

/**
 * Rolls a pending request for a hero, using the hero's own modifiers. The DM
 * asks, the rules decide the bonus, the dice decide the rest.
 */
export function rollForRequest(
  state: CampaignState,
  requestId: string,
  sheet: CharacterSheet,
  rng: Rng | FaceSource,
): NewEvent[] {
  const p = state.pendingChecks[requestId];
  if (!p) return [];
  const mode = (p.mode as "normal" | "advantage" | "disadvantage" | undefined) ?? "normal";
  if (p.kind === "roll" && p.dice) {
    return [
      {
        type: "roll",
        actor: p.characterId,
        label: p.label,
        answers: requestId,
        result: { kind: "dice", roll: roll(p.dice, rng) },
      },
    ];
  }
  if (p.kind === "death") {
    // Death saves: a plain d20; 10 or more succeeds, a 20 revives, a 1 counts twice.
    const r = rollD20({ modifier: 0 }, rng);
    return [
      {
        type: "roll",
        actor: p.characterId,
        label: p.label,
        answers: requestId,
        result: { kind: "d20", roll: r, dc: 10, success: r.natural >= 10 },
      },
      { type: "death-save", actor: p.characterId, targetId: p.characterId, natural: r.natural },
    ];
  }
  const modifier = modifierFor(p, sheet);
  const r = rollD20({ modifier, mode }, rng);
  const success =
    p.dc === undefined
      ? undefined
      : p.kind === "attack"
        ? r.isFumble
          ? false
          : r.isCritical
            ? true
            : r.total >= p.dc
        : r.total >= p.dc;
  const result: RollEvent["result"] = {
    kind: "d20",
    roll: r,
    ...(p.dc !== undefined ? { dc: p.dc } : {}),
    ...(success !== undefined ? { success } : {}),
  };
  return [
    {
      type: "roll",
      actor: p.characterId,
      label: p.label,
      answers: requestId,
      result,
      ...(p.helpedBy?.length ? { helpedBy: p.helpedBy } : {}),
    },
  ];
}

export interface TableOptions {
  id: string;
  rules: Ruleset;
  provider: DmProvider;
  store: EventStore;
  /** Current sheets for the heroes at the table. */
  sheets: () => CharacterSheet[];
  rng?: Rng;
  /** Max steps in a row without player input (foes' turns chain). */
  maxChain?: number;
  /** Pause after each foe's turn, in ms, so people can follow the blows. */
  beat?: number | (() => number);
  /**
   * How long heroes have to answer a blow outside their turn, in ms. Left out,
   * blows land at once and nobody is asked.
   */
  reactionWait?: number;
  /** Told when a DM that takes its time (a language model) starts and stops thinking. */
  onThinking?: (thinking: boolean) => void;
  /** The adventure book this table plays, if any. */
  book?: () => BookBrief | undefined;
}

type Listener = (events: GameEvent[], state: CampaignState) => void;

export class GameTable {
  events: GameEvent[] = [];
  state: CampaignState;
  /** Something is being played out: the DM is answering or foes are acting. */
  busy = false;
  /** The Dungeon Master itself is being waited for. */
  thinking = false;
  lastRejected: AppliedTurn["rejected"] = [];
  private listeners = new Set<Listener>();
  private rng: Rng;
  /** Runs out when nobody answers a held blow. */
  private clock: { id: string; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(private opts: TableOptions) {
    this.state = emptyCampaign(opts.id);
    this.rng = opts.rng ?? Math.random;
  }

  async load(): Promise<this> {
    this.events = await this.opts.store.load();
    this.state = foldEvents(this.events, this.opts.id);
    return this;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  async append(newEvents: NewEvent[]): Promise<GameEvent[]> {
    const stamped = newEvents.map((e) => stamp(e));
    if (!stamped.length) return stamped;
    await this.opts.store.append(stamped);
    this.events = [...this.events, ...stamped];
    this.state = stamped.some((e) => e.type === "event.undone")
      ? foldEvents(this.events, this.opts.id)
      : stamped.reduce(applyCampaignEvent, this.state);
    for (const fn of this.listeners) fn(stamped, this.state);
    return stamped;
  }

  private think(on: boolean) {
    if (this.thinking === on || this.opts.provider.instant) return;
    this.thinking = on;
    this.opts.onThinking?.(on);
  }

  private get tactics() {
    return {
      state: this.state,
      sheets: this.opts.sheets(),
      rules: this.opts.rules,
      reactions: Boolean(this.opts.reactionWait),
    };
  }
  private get book() {
    return this.opts.book?.() ?? this.opts.provider.fallbackBook;
  }

  /**
   * Plays everything that needs no player: the DM's answers, then foes and
   * fallen heroes in turn, until someone at the table is up.
   */
  async runDm(signal?: AbortSignal): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      let asked = 0;
      for (let i = 0; i < (this.opts.maxChain ?? 40); i++) {
        if (dmShouldAct(this.state, this.events)) {
          // A DM that keeps acting without a word must not run on for ever
          if (++asked > 6) break;
          this.think(true);
          const input = buildDmInput(
            this.state,
            this.events,
            this.opts.sheets(),
            this.opts.rules,
            this.book,
          );
          const turn = await this.opts.provider.takeTurn(input, signal);
          const applied = applyDmTurn(turn, input, this.opts.rules, this.rng);
          this.lastRejected = applied.rejected;
          this.think(false);
          if (!applied.events.length) break;
          await this.append(applied.events);
          continue;
        }
        const step = autoStep(this.tactics, this.sinceTurn(), this.rng);
        if (!step?.length) break;
        await this.append(step);
        // Only between foes: a player who is up never waits.
        const { beat } = this.opts;
        if (beat && currentTurn(this.state)?.kind === "monster")
          await new Promise((r) => setTimeout(r, typeof beat === "function" ? beat() : beat));
      }
    } finally {
      this.think(false);
      this.busy = false;
      this.watchReaction();
    }
  }

  /** A held blow lands by itself when nobody answers in time. */
  private watchReaction() {
    const held = this.state.reaction;
    if (this.clock && this.clock.id !== held?.requestId) {
      clearTimeout(this.clock.timer);
      this.clock = null;
    }
    if (!held || this.clock) return;
    const timer = setTimeout(() => {
      this.clock = null;
      void this.letLand(held.requestId);
    }, this.opts.reactionWait ?? 0);
    this.clock = { id: held.requestId, timer };
  }

  private async letLand(requestId: string) {
    while (this.state.reaction?.requestId === requestId) {
      const { characterId } = this.state.reaction.options[0]!;
      await this.append(
        resolvePartyMove(
          this.tactics,
          { type: "react", requestId, characterId, kind: null },
          Date.now(),
          this.rng,
        ),
      );
    }
    await this.runDm();
  }

  /** Stops waiting for anyone, when the table is put away. */
  close() {
    if (this.clock) clearTimeout(this.clock.timer);
    this.clock = null;
  }

  /** The players settle something among themselves. Throws `NotAllowed`. */
  async party(move: PartyMove, settle = true): Promise<void> {
    await this.append(resolvePartyMove(this.tactics, move, Date.now(), this.rng));
    if (settle) await this.runDm();
  }

  /** What has happened in the current turn of the fight. */
  private sinceTurn(): GameEvent[] {
    const live = liveEvents(this.events);
    let i = live.length - 1;
    while (i >= 0 && live[i]!.type !== "turn.advanced" && live[i]!.type !== "combat.started") i--;
    return live.slice(i + 1);
  }

  /**
   * A hero speaks or does something in words. With `settle` off, the caller
   * runs the DM itself afterwards (hosts answer the phone first). Words that
   * would take the whole party elsewhere are put to the others first;
   * `speaksFor` are the heroes the same player also runs.
   */
  async say(
    characterId: string,
    text: string,
    via: "voice" | "text" = "text",
    pointId?: string,
    settle = true,
    speaksFor: string[] = [],
  ): Promise<void> {
    if (leavesPlace(this.state, text, pointId)) {
      const ask = proposeLeaving(this.state, characterId, text, via, pointId, speaksFor);
      if (ask) {
        await this.append(ask);
        return;
      }
      if (this.state.departure)
        await this.append([{ type: "departure.closed", actor: characterId, left: true }]);
    }
    // "I attack the goblin" is the same as pressing the button.
    const mine = this.state.combat && !Object.keys(this.state.pendingChecks).length && !this.busy;
    const action = mine ? parseHeroAction(text, this.tactics, characterId) : null;
    if (action)
      try {
        await this.act(characterId, action, [], settle);
        return;
      } catch (e) {
        if (!(e instanceof NotAllowed)) throw e;
        await this.append([
          { type: "narration", actor: "dm", speaker: "Narrator", text: e.message, aside: true },
        ]);
        return;
      }
    await this.append([
      {
        type: "player.said",
        actor: characterId,
        characterId,
        text,
        via,
        ...(pointId ? { pointId } : {}),
      },
      ...(pointId?.startsWith("share:")
        ? [
            {
              type: "whisper.shared",
              actor: characterId,
              whisperId: pointId.slice("share:".length),
            } as NewEvent,
          ]
        : []),
    ]);
    if (settle) await this.runDm();
  }

  /** A hero's action, settled at once with the dice they threw. Throws `NotAllowed`. */
  async act(
    characterId: string,
    action: HeroAction,
    faces: number[] = [],
    settle = true,
  ): Promise<void> {
    if (this.busy) throw new NotAllowed("Wait for the others to finish.");
    await this.append(
      resolveHeroAction(this.tactics, characterId, action, replayFaces(faces, this.rng), this.rng),
    );
    if (settle) await this.runDm();
  }

  /** A hero walks somewhere on the board. Throws `NotAllowed`. */
  async move(characterId: string, x: number, y: number, settle = true): Promise<void> {
    if (this.busy && this.state.combat) throw new NotAllowed("Wait for the others to finish.");
    await this.append(resolveMove(this.tactics, characterId, { x, y }, this.rng));
    if (settle) await this.runDm();
  }

  async rollPending(requestId: string, sheet: CharacterSheet, rng: Rng | FaceSource = this.rng) {
    const e = rollForRequest(this.state, requestId, sheet, rng);
    if (!e.length) return;
    await this.append(e);
    await this.runDm();
  }

  async undo(eventId: string) {
    await this.append([{ type: "event.undone", actor: "dm", eventId }]);
  }
}
