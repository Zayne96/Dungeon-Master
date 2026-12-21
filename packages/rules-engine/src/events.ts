/**
 * Event-sourcing primitives. Every state change in a game is an event appended
 * to a log; state is a fold over the log (see campaign.ts). This enables replay,
 * DM undo, async turns and "the story so far" recaps.
 */
import type { RollResult } from "./dice.js";
import type { D20Roll } from "./checks.js";
import type { DamageType, Defenses } from "./hitpoints.js";
import type { Condition } from "./conditions.js";

export interface EventBase {
  id: string;
  at: string;
  /** Who caused it: a character id, "dm", or "system". */
  actor: string;
}

export interface RollEvent extends EventBase {
  type: "roll";
  label: string;
  /** Free-form dice (damage, ability scores) or a d20 test. */
  result:
    | { kind: "dice"; roll: RollResult }
    | { kind: "d20"; roll: D20Roll; dc?: number; success?: boolean };
  /** The roll was asked for by the DM (request id), so the DM loop can resume when it lands. */
  answers?: string;
}

export interface NoteEvent extends EventBase {
  type: "note";
  text: string;
}

export type CampaignEventBody =
  | {
      type: "campaign.created";
      name: string;
      seed: number;
      tone?: string;
      premise?: string;
      /** The adventure book being played, if any (a campaign id from a content pack). */
      bookId?: string;
    }
  /** The party has moved on to a chapter of the adventure book (0-based). */
  | { type: "chapter.reached"; chapter: number; title?: string }
  | {
      type: "party.joined";
      characterId: string;
      name: string;
      maxHp: number;
      ac: number;
      level: number;
      slots?: number[];
      passivePerception?: number;
    }
  | { type: "party.left"; characterId: string }
  | {
      type: "narration";
      speaker: string;
      text: string;
      mood?: string;
      /** Short hints for what the players might do next. */
      suggestions?: string[];
    }
  | { type: "player.said"; characterId: string; text: string; via: "voice" | "text" }
  | {
      type: "scene.set";
      title: string;
      description: string;
      /** The board: kind and seed, plus the scene plan it was made from (see @dnd/mapgen). */
      map?: { kind: string; seed: number; plan?: Record<string, unknown> };
      ambience?: string;
    }
  | {
      type: "check.requested";
      requestId: string;
      characterId: string;
      label: string;
      /** check, save, attack, death (d20 tests) or roll (free dice such as damage). */
      kind?: "check" | "save" | "attack" | "roll" | "death";
      ability?: string;
      skill?: string;
      dc?: number;
      mode?: "normal" | "advantage" | "disadvantage";
      /** For kind "roll": the dice to roll, e.g. "1d8+3". */
      dice?: string;
    }
  | {
      type: "monster.spawned";
      instanceId: string;
      monsterId: string;
      name: string;
      maxHp: number;
      ac: number;
      defenses?: Defenses;
      position?: { x: number; y: number };
    }
  | { type: "monster.removed"; instanceId: string }
  | { type: "combat.started"; order: { id: string; initiative: number }[] }
  | { type: "turn.advanced" }
  | { type: "combat.ended" }
  | {
      type: "damage.applied";
      targetId: string;
      amount: number;
      damageType?: DamageType;
      critical?: boolean;
      source?: string;
    }
  | { type: "healed"; targetId: string; amount: number; source?: string }
  | { type: "temp-hp.granted"; targetId: string; amount: number }
  | { type: "death-save"; targetId: string; natural: number }
  | { type: "condition.added"; targetId: string; condition: Condition }
  | { type: "condition.removed"; targetId: string; condition: Condition }
  | { type: "token.moved"; tokenId: string; x: number; y: number }
  | { type: "fog.revealed"; cells: [number, number][] }
  | { type: "slot.spent"; characterId: string; level: number }
  | { type: "rest.taken"; kind: "short" | "long"; characterIds: string[] }
  | { type: "xp.awarded"; amount: number; characterIds: string[]; reason?: string }
  | { type: "item.gained"; characterId: string; item: string; qty: number }
  | { type: "gold.changed"; characterId: string; amount: number }
  | {
      type: "quest.updated";
      questId: string;
      title: string;
      status: "active" | "completed" | "failed";
      note?: string;
    }
  | { type: "journal.entry"; text: string }
  | { type: "event.undone"; eventId: string };

export type CampaignEvent = EventBase & CampaignEventBody;

export type GameEvent = RollEvent | NoteEvent | CampaignEvent;

export type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;

export function makeEventId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class EventLog<E extends { id: string; at: string } = GameEvent> {
  private events: E[] = [];
  private listeners = new Set<(e: E) => void>();

  constructor(initial: E[] = []) {
    this.events = [...initial];
  }

  append(e: DistributiveOmit<E, "id" | "at"> & Partial<Pick<E, "id" | "at">>): E {
    const full = {
      ...e,
      id: e.id ?? makeEventId(),
      at: e.at ?? new Date().toISOString(),
    } as unknown as E;
    this.events.push(full);
    this.listeners.forEach((l) => l(full));
    return full;
  }

  all(): readonly E[] {
    return this.events;
  }

  subscribe(fn: (e: E) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  fold<S>(initial: S, reducer: (state: S, e: E) => S): S {
    return this.events.reduce(reducer, initial);
  }
}
