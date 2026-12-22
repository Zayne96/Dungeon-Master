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
  /** Friends who lent a hand with the roll. */
  helpedBy?: string[];
}

/** Short-lived combat states that are not conditions. */
export type Stance =
  "dodging" | "disengaged" | "hidden" | "helped" | "raging" | "reacted" | "sneaked" | "shielded";

/** How a hero can answer a blow outside their own turn. */
export type ReactionKind = "shield" | "uncanny-dodge" | "guard";

export interface ReactionOption {
  characterId: string;
  kind: ReactionKind;
}

/** A blow that is about to land, held while the heroes who could answer it decide. */
export interface HeldBlow {
  requestId: string;
  foeId: string;
  targetId: string;
  /** Damage if nobody steps in. */
  amount: number;
  damageType?: DamageType;
  critical?: boolean;
  /** Name of the attack. */
  attack: string;
  options: ReactionOption[];
  /** The rest of the foe's turn, picked up once the blow is settled. */
  rest: { left: number; ranged: boolean; moved: boolean; total: number; landed: number };
}

/** Somebody or something in a scene the players can choose to deal with. */
export interface ScenePoint {
  id: string;
  kind: "person" | "thing" | "way";
  label: string;
  sub?: string;
  /** Where it stands on the board, if it does. */
  x?: number;
  y?: number;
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
      /** The table waits for its players: the story opens with "story.begun". */
      gather?: boolean;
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
  /** A player is ready (or not yet) for the story to open. */
  | { type: "ready.changed"; characterId: string; on: boolean }
  /** Everyone is here: the story opens. */
  | { type: "story.begun" }
  /** One hero wants the party to move on; the others are asked. */
  | {
      type: "departure.proposed";
      characterId: string;
      text: string;
      via: "voice" | "text";
      pointId?: string;
      /** Heroes who agree from the start (the ones the same player runs). */
      agreed: string[];
    }
  | { type: "departure.agreed"; characterIds: string[] }
  /** The question is settled: the party leaves, or somebody wants to stay. */
  | { type: "departure.closed"; left: boolean }
  /** Something only one hero notices or knows. Only that player's phone shows it. */
  | { type: "whisper"; characterId: string; text: string; secret?: string }
  | { type: "whisper.shared"; whisperId: string }
  /** A friend helps with a roll that is waiting. */
  | { type: "check.helped"; requestId: string; characterId: string }
  /** Trouble the party has stirred up, 0 to 3. The next fight is the worse for it. */
  | { type: "danger.changed"; level: number; reason?: string }
  | ({ type: "reaction.offered" } & HeldBlow)
  /** `kind` is null when the hero lets the blow land. */
  | {
      type: "reaction.answered";
      requestId: string;
      characterId: string;
      kind: ReactionKind | null;
    }
  | {
      type: "narration";
      speaker: string;
      text: string;
      mood?: string;
      /** Short hints for what the players might do next. */
      suggestions?: string[];
      /** Blow-by-blow: shown on every screen, but not read aloud. */
      aside?: boolean;
    }
  | {
      type: "player.said";
      characterId: string;
      text: string;
      via: "voice" | "text";
      /** The person, thing or way in the scene this is about, when it was picked from the list. */
      pointId?: string;
    }
  /** A hero spent their action or bonus action (or a once-per-rest feature) this turn. */
  | {
      type: "action.used";
      characterId: string;
      cost: "action" | "bonus" | "reaction" | "free";
      name: string;
      /** Feature id to mark as spent until a rest, e.g. "second-wind". */
      feature?: string;
      /** Extra movement in feet this turn (Dash). */
      dash?: number;
      /** Gives the action back (Action Surge). */
      refresh?: boolean;
    }
  | { type: "stance.changed"; targetId: string; stance: Stance; on: boolean }
  | { type: "item.used"; characterId: string; item: string }
  /** Something in the scene has been dealt with. */
  | { type: "point.visited"; pointId: string }
  | {
      type: "scene.set";
      title: string;
      description: string;
      /** The board: kind and seed, plus the scene plan it was made from (see @dnd/mapgen). */
      map?: { kind: string; seed: number; plan?: Record<string, unknown> };
      ambience?: string;
      /** Who and what is here, and the ways on, for the players to pick from. */
      points?: ScenePoint[];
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
      /** What a failure would cost, told before the dice are thrown. */
      stakes?: string;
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
      /** Below 1: weaker than its stat block, so a small party stands a chance. */
      might?: number;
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
  /** `feet` is the movement it cost, counted against the turn in combat. */
  | { type: "token.moved"; tokenId: string; x: number; y: number; feet?: number }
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
