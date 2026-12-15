import type { DmInput } from "./context.js";
import type { DmTurn } from "./schema.js";

/** Anything that can play the Dungeon Master: a language model, a scripted mock, a human. */
export interface DmProvider {
  readonly name: string;
  takeTurn(input: DmInput, signal?: AbortSignal): Promise<DmTurn>;
}
