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
import { buildDmInput, eventsSinceDm, liveEvents, type BookBrief } from "./context.js";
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

/** Is it the DM's move? After a player speaks, once every requested roll is in, or on a monster's turn. */
export function dmShouldAct(state: CampaignState, events: GameEvent[]): boolean {
  if (!state.scene) return true;
  if (Object.keys(state.pendingChecks).length) return false;
  const recent = eventsSinceDm(events);
  if (recent.some((e) => e.type === "player.said" || (e.type === "roll" && e.answers))) return true;
  const t = currentTurn(state);
  return Boolean(state.combat && t?.kind === "monster");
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
  let modifier = 0;
  const ability = (p.ability ?? "str") as Ability;
  if (p.kind === "attack") {
    const best = [...sheet.attacks].sort((a, b) => b.attackBonus - a.attackBonus)[0];
    modifier = best?.attackBonus ?? sheet.modifiers[ability] + sheet.proficiencyBonus;
  } else if (p.kind === "save") {
    modifier = sheet.savingThrows[ability]?.modifier ?? sheet.modifiers[ability];
  } else if (p.skill && isSkill(p.skill)) {
    modifier = sheet.skills[p.skill].modifier;
  } else {
    modifier = sheet.modifiers[ability];
  }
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
  return [{ type: "roll", actor: p.characterId, label: p.label, answers: requestId, result }];
}

export interface TableOptions {
  id: string;
  rules: Ruleset;
  provider: DmProvider;
  store: EventStore;
  /** Current sheets for the heroes at the table. */
  sheets: () => CharacterSheet[];
  rng?: Rng;
  /** Max DM turns in a row without player input (monster turns chain). */
  maxChain?: number;
  /** The adventure book this table plays, if any. */
  book?: () => BookBrief | undefined;
}

type Listener = (events: GameEvent[], state: CampaignState) => void;

export class GameTable {
  events: GameEvent[] = [];
  state: CampaignState;
  busy = false;
  lastRejected: AppliedTurn["rejected"] = [];
  private listeners = new Set<Listener>();
  private rng: Rng;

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

  /** Let the DM respond as many times as the rules call for (e.g. chained monster turns). */
  async runDm(signal?: AbortSignal): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let i = 0; i < (this.opts.maxChain ?? 6); i++) {
        if (!dmShouldAct(this.state, this.events)) break;
        const input = buildDmInput(
          this.state,
          this.events,
          this.opts.sheets(),
          this.opts.rules,
          this.opts.book?.(),
        );
        const turn = await this.opts.provider.takeTurn(input, signal);
        const applied = applyDmTurn(turn, input, this.opts.rules, this.rng);
        this.lastRejected = applied.rejected;
        if (!applied.events.length) break;
        await this.append(applied.events);
      }
    } finally {
      this.busy = false;
    }
  }

  async say(characterId: string, text: string, via: "voice" | "text" = "text") {
    await this.append([{ type: "player.said", actor: characterId, characterId, text, via }]);
    await this.runDm();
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
