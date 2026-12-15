import { defaultRng, type Rng } from "./rng.js";
import type { FaceSource } from "./dice.js";

export type RollMode = "normal" | "advantage" | "disadvantage";

/** Advantage and disadvantage cancel out, no matter how many sources of each (PHB/SRD rule). */
export function resolveRollMode(sources: {
  advantage?: number | boolean;
  disadvantage?: number | boolean;
}): RollMode {
  const adv = Boolean(sources.advantage);
  const dis = Boolean(sources.disadvantage);
  if (adv && !dis) return "advantage";
  if (dis && !adv) return "disadvantage";
  return "normal";
}

export interface D20Roll {
  mode: RollMode;
  /** Both dice when rolling with advantage/disadvantage, otherwise one. */
  rolls: number[];
  natural: number;
  modifier: number;
  total: number;
  isCritical: boolean;
  isFumble: boolean;
}

function face(rng: Rng | FaceSource): number {
  return rng.length >= 1 ? (rng as FaceSource)(20) : Math.floor((rng as Rng)() * 20) + 1;
}

export function rollD20(
  opts: { modifier?: number; mode?: RollMode; critRange?: number } = {},
  rng: Rng | FaceSource = defaultRng,
): D20Roll {
  const mode = opts.mode ?? "normal";
  const modifier = opts.modifier ?? 0;
  const rolls = mode === "normal" ? [face(rng)] : [face(rng), face(rng)];
  const natural =
    mode === "advantage"
      ? Math.max(...rolls)
      : mode === "disadvantage"
        ? Math.min(...rolls)
        : rolls[0]!;
  return {
    mode,
    rolls,
    natural,
    modifier,
    total: natural + modifier,
    isCritical: natural >= (opts.critRange ?? 20),
    isFumble: natural === 1,
  };
}

export interface CheckResult extends D20Roll {
  dc: number;
  success: boolean;
}

/**
 * Ability checks and saving throws. Per 5e, a natural 20 or 1 has no special
 * meaning on checks or saves (only on attack rolls and death saves).
 */
export function check(
  opts: { modifier: number; dc: number; mode?: RollMode },
  rng: Rng | FaceSource = defaultRng,
): CheckResult {
  const r = rollD20({ modifier: opts.modifier, mode: opts.mode ?? "normal" }, rng);
  return { ...r, dc: opts.dc, success: r.total >= opts.dc };
}

export interface AttackResult extends D20Roll {
  targetAc: number;
  hit: boolean;
}

/** Attack roll: natural 20 always hits (critical), natural 1 always misses. */
export function attackRoll(
  opts: { attackBonus: number; targetAc: number; mode?: RollMode; critRange?: number },
  rng: Rng | FaceSource = defaultRng,
): AttackResult {
  const r = rollD20(
    { modifier: opts.attackBonus, mode: opts.mode ?? "normal", critRange: opts.critRange ?? 20 },
    rng,
  );
  const hit = r.isFumble ? false : r.isCritical ? true : r.total >= opts.targetAc;
  return { ...r, isCritical: r.isCritical && !r.isFumble, targetAc: opts.targetAc, hit };
}

/** Contest (e.g. grapple): ties keep the status quo, reported here as defender wins. */
export function contest(
  a: { modifier: number; mode?: RollMode },
  b: { modifier: number; mode?: RollMode },
  rng: Rng | FaceSource = defaultRng,
): { a: D20Roll; b: D20Roll; winner: "a" | "b" } {
  const ra = rollD20({ modifier: a.modifier, mode: a.mode ?? "normal" }, rng);
  const rb = rollD20({ modifier: b.modifier, mode: b.mode ?? "normal" }, rng);
  return { a: ra, b: rb, winner: ra.total > rb.total ? "a" : "b" };
}

export const DIFFICULTY = {
  veryEasy: 5,
  easy: 10,
  medium: 15,
  hard: 20,
  veryHard: 25,
  nearlyImpossible: 30,
} as const;
