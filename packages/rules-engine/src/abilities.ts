import { rollExpression, parseDice, type RollResult, type FaceSource } from "./dice.js";
import { defaultRng, type Rng } from "./rng.js";

export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
export type Ability = (typeof ABILITIES)[number];
export type AbilityScores = Record<Ability, number>;

export const ABILITY_NAMES: Record<Ability, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function formatModifier(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

export const POINT_BUY_BUDGET = 27;
const POINT_BUY_COST: Record<number, number> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9,
};

export function pointBuyCost(score: number): number {
  const c = POINT_BUY_COST[score];
  if (c === undefined) throw new RangeError(`point buy scores must be 8-15, got ${score}`);
  return c;
}

export function pointBuySpent(scores: AbilityScores): number {
  return ABILITIES.reduce((s, a) => s + pointBuyCost(scores[a]), 0);
}

export function validatePointBuy(scores: AbilityScores): {
  valid: boolean;
  spent: number;
  errors: string[];
} {
  const errors: string[] = [];
  let spent = 0;
  for (const a of ABILITIES) {
    const v = scores[a];
    if (!(v in POINT_BUY_COST)) errors.push(`${ABILITY_NAMES[a]} must be between 8 and 15`);
    else spent += POINT_BUY_COST[v]!;
  }
  if (spent > POINT_BUY_BUDGET) errors.push(`spent ${spent} of ${POINT_BUY_BUDGET} points`);
  return { valid: errors.length === 0, spent, errors };
}

export function isStandardArrayAssignment(scores: AbilityScores): boolean {
  const sorted = ABILITIES.map((a) => scores[a]).sort((a, b) => b - a);
  return sorted.every((v, i) => v === STANDARD_ARRAY[i]);
}

/** Classic 4d6, drop the lowest, six times. Returns full roll detail so the UI can show every die. */
export function rollAbilityScores(rng: Rng | FaceSource = defaultRng): RollResult[] {
  const expr = parseDice("4d6kh3");
  return Array.from({ length: 6 }, () => ({
    ...rollExpression(expr, rng),
    notation: "4d6 drop lowest",
  }));
}

export function emptyScores(value = 10): AbilityScores {
  return { str: value, dex: value, con: value, int: value, wis: value, cha: value };
}

export function addScores(
  base: AbilityScores,
  ...bonuses: Partial<AbilityScores>[]
): AbilityScores {
  const out = { ...base };
  for (const b of bonuses) for (const a of ABILITIES) out[a] += b[a] ?? 0;
  for (const a of ABILITIES) out[a] = Math.min(out[a], 20);
  return out;
}
