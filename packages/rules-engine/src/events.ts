/**
 * Event-sourcing primitives. Every state change in a game is an event appended
 * to a log; state is a fold over the log. This enables replay, DM undo, async
 * turns and "the story so far" recaps. M1 only uses roll events; later
 * milestones add more variants to GameEvent.
 */
import type { RollResult } from "./dice.js";
import type { D20Roll } from "./checks.js";

interface EventBase {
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
}

export interface NoteEvent extends EventBase {
  type: "note";
  text: string;
}

export type GameEvent = RollEvent | NoteEvent;

export type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;

export class EventLog<E extends { id: string; at: string } = GameEvent> {
  private events: E[] = [];
  private listeners = new Set<(e: E) => void>();

  constructor(initial: E[] = []) {
    this.events = [...initial];
  }

  append(e: DistributiveOmit<E, "id" | "at"> & Partial<Pick<E, "id" | "at">>): E {
    const full = {
      ...e,
      id: e.id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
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
