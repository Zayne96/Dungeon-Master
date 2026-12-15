import type { RollMode } from "./checks.js";
import type { Ability } from "./abilities.js";

/** SRD conditions. Descriptions live in content; the engine only knows mechanics. */
export const CONDITIONS = [
  "blinded",
  "charmed",
  "deafened",
  "frightened",
  "grappled",
  "incapacitated",
  "invisible",
  "paralyzed",
  "petrified",
  "poisoned",
  "prone",
  "restrained",
  "stunned",
  "unconscious",
] as const;
export type Condition = (typeof CONDITIONS)[number];

/** Conditions that leave a creature unable to take actions or reactions. */
const INCAPACITATING: Condition[] = [
  "incapacitated",
  "paralyzed",
  "petrified",
  "stunned",
  "unconscious",
];

export function isIncapacitated(c: readonly Condition[]): boolean {
  return c.some((x) => INCAPACITATING.includes(x));
}

export function speedMultiplier(c: readonly Condition[]): number {
  return c.some((x) =>
    ["grappled", "restrained", "paralyzed", "petrified", "stunned", "unconscious"].includes(x),
  )
    ? 0
    : 1;
}

function combine(adv: number, dis: number): RollMode {
  if (adv && !dis) return "advantage";
  if (dis && !adv) return "disadvantage";
  return "normal";
}

/**
 * Advantage state for an attack roll from the attacker's and target's conditions.
 * `withinFive` matters for prone targets and for auto-crits on paralyzed/unconscious targets.
 */
export function attackRollMode(
  attacker: readonly Condition[],
  target: readonly Condition[],
  opts: {
    ranged?: boolean;
    withinFive?: boolean;
    extraAdvantage?: boolean;
    extraDisadvantage?: boolean;
  } = {},
): { mode: RollMode; autoCritOnHit: boolean } {
  let adv = opts.extraAdvantage ? 1 : 0;
  let dis = opts.extraDisadvantage ? 1 : 0;
  if (attacker.includes("blinded")) dis++;
  if (attacker.includes("frightened")) dis++;
  if (attacker.includes("poisoned")) dis++;
  if (attacker.includes("prone")) dis++;
  if (attacker.includes("restrained")) dis++;
  if (attacker.includes("invisible")) adv++;
  if (target.includes("invisible")) dis++;
  if (
    target.some((c) =>
      ["blinded", "paralyzed", "petrified", "restrained", "stunned", "unconscious"].includes(c),
    )
  )
    adv++;
  if (target.includes("prone")) opts.withinFive && !opts.ranged ? adv++ : dis++;
  const helpless = target.includes("paralyzed") || target.includes("unconscious");
  return { mode: combine(adv, dis), autoCritOnHit: helpless && Boolean(opts.withinFive) };
}

/** Roll mode for an ability check made by a creature with these conditions. */
export function abilityCheckMode(c: readonly Condition[]): RollMode {
  return combine(0, c.includes("poisoned") || c.includes("frightened") ? 1 : 0);
}

/** Saving throws: some conditions auto-fail STR and DEX saves; restrained has disadvantage on DEX. */
export function savingThrowEffect(
  c: readonly Condition[],
  ability: Ability,
): { autoFail: boolean; mode: RollMode } {
  const autoFail =
    (ability === "str" || ability === "dex") &&
    c.some((x) => ["paralyzed", "petrified", "stunned", "unconscious"].includes(x));
  return { autoFail, mode: combine(0, ability === "dex" && c.includes("restrained") ? 1 : 0) };
}
