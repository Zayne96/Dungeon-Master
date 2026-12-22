import type { BookBrief, DmInput } from "./context.js";
import type { DmTurn } from "./schema.js";

/** Anything that can play the Dungeon Master: a language model, a scripted mock, a human. */
export interface DmProvider {
  readonly name: string;
  /** The adventure to play when the table has not chosen one. */
  readonly fallbackBook?: BookBrief;
  /** Answers at once, so nobody needs telling that it is thinking. */
  readonly instant?: boolean;
  takeTurn(input: DmInput, signal?: AbortSignal): Promise<DmTurn>;
}
