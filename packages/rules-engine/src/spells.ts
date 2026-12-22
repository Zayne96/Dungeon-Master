import type { Ability } from "./abilities.js";
import type { DamageType } from "./hitpoints.js";
import { assertLevel } from "./progression.js";
import { parseDice } from "./dice.js";
import type { Condition } from "./conditions.js";

export const SPELL_SCHOOLS = [
  "abjuration",
  "conjuration",
  "divination",
  "enchantment",
  "evocation",
  "illusion",
  "necromancy",
  "transmutation",
] as const;
export type SpellSchool = (typeof SPELL_SCHOOLS)[number];

export interface SpellEffect {
  kind: "attack" | "save" | "heal" | "auto" | "utility";
  /** Base damage or healing dice, e.g. "1d10" or "8d6". */
  dice?: string;
  damageType?: DamageType;
  save?: Ability;
  /** On a successful save: half damage, or no effect. */
  onSave?: "half" | "none";
  /** Add the caster's spellcasting modifier (e.g. Cure Wounds). */
  addModifier?: boolean;
  /** Cantrip scaling: dice count grows at levels 5, 11 and 17. */
  cantripScaling?: boolean;
  /** Extra dice for each slot level above the spell's level. */
  perSlot?: string;
  /** Number of separate attacks/missiles at base level (e.g. magic missile 3). */
  count?: number;
  /** Extra attacks/missiles per slot level above base. */
  countPerSlot?: number;
  conditions?: Condition[];
  /** Feet around the target that are caught too (burst spells). */
  area?: number;
}

export interface Spell {
  id: string;
  name: string;
  level: number;
  school: SpellSchool;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  concentration?: boolean;
  ritual?: boolean;
  classes: string[];
  description: string;
  higherLevels?: string;
  effect?: SpellEffect;
  source?: { pack: string; attribution?: string };
}

type SlotRow = [number, number, number, number, number, number, number, number, number];
const FULL: SlotRow[] = [
  [2, 0, 0, 0, 0, 0, 0, 0, 0],
  [3, 0, 0, 0, 0, 0, 0, 0, 0],
  [4, 2, 0, 0, 0, 0, 0, 0, 0],
  [4, 3, 0, 0, 0, 0, 0, 0, 0],
  [4, 3, 2, 0, 0, 0, 0, 0, 0],
  [4, 3, 3, 0, 0, 0, 0, 0, 0],
  [4, 3, 3, 1, 0, 0, 0, 0, 0],
  [4, 3, 3, 2, 0, 0, 0, 0, 0],
  [4, 3, 3, 3, 1, 0, 0, 0, 0],
  [4, 3, 3, 3, 2, 0, 0, 0, 0],
  [4, 3, 3, 3, 2, 1, 0, 0, 0],
  [4, 3, 3, 3, 2, 1, 0, 0, 0],
  [4, 3, 3, 3, 2, 1, 1, 0, 0],
  [4, 3, 3, 3, 2, 1, 1, 0, 0],
  [4, 3, 3, 3, 2, 1, 1, 1, 0],
  [4, 3, 3, 3, 2, 1, 1, 1, 0],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
const PACT: [number, number][] = [
  [1, 1],
  [2, 1],
  [2, 2],
  [2, 2],
  [2, 3],
  [2, 3],
  [2, 4],
  [2, 4],
  [2, 5],
  [2, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [4, 5],
  [4, 5],
  [4, 5],
  [4, 5],
];

export type Progression = "full" | "half" | "pact";

/** Spell slots by slot level (index 0 = 1st level). Pact magic: all slots share one level. */
export function spellSlots(progression: Progression, level: number): number[] {
  assertLevel(level);
  if (progression === "full") return [...FULL[level - 1]!];
  if (progression === "half") {
    if (level < 2) return [0, 0, 0, 0, 0, 0, 0, 0, 0];
    // Half casters use the full table at half their level, rounded up.
    const row = [...FULL[Math.ceil(level / 2) - 1]!];
    return row.map((n, i) => (i < 5 ? n : 0));
  }
  const [count, slotLevel] = PACT[level - 1]!;
  return Array.from({ length: 9 }, (_, i) => (i === slotLevel - 1 ? count : 0));
}

export function maxSpellLevel(progression: Progression, level: number): number {
  const slots = spellSlots(progression, level);
  let max = 0;
  slots.forEach((n, i) => n > 0 && (max = i + 1));
  return max;
}

/** Number of cantrip dice for a character level (1, 2, 3 or 4). */
export function cantripDiceMultiplier(level: number): number {
  return level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
}

function scaleDice(dice: string, factor: number): string {
  const t = parseDice(dice).terms[0];
  if (!t || t.kind !== "dice") return dice;
  return `${t.count * factor}d${t.sides}`;
}

function addDice(a: string, b: string, times: number): string {
  if (times <= 0) return a;
  const ta = parseDice(a).terms[0];
  const tb = parseDice(b).terms[0];
  if (ta?.kind === "dice" && tb?.kind === "dice" && ta.sides === tb.sides)
    return `${ta.count + tb.count * times}d${ta.sides}`;
  return `${a}+${Array.from({ length: times }, () => b).join("+")}`;
}

/** Resolve the dice a spell rolls at a given character level and slot level. */
export function spellDice(
  spell: Pick<Spell, "level" | "effect">,
  opts: { casterLevel: number; slotLevel?: number; modifier?: number },
): { dice: string; count: number } | null {
  const e = spell.effect;
  if (!e?.dice) return null;
  const slot = Math.max(spell.level, opts.slotLevel ?? spell.level);
  let dice = e.dice;
  if (spell.level === 0 && e.cantripScaling)
    dice = scaleDice(dice, cantripDiceMultiplier(opts.casterLevel));
  if (e.perSlot) dice = addDice(dice, e.perSlot, slot - spell.level);
  if (e.addModifier && opts.modifier)
    dice += opts.modifier > 0 ? `+${opts.modifier}` : `${opts.modifier}`;
  const count = (e.count ?? 1) + (e.countPerSlot ?? 0) * (slot - spell.level);
  return { dice, count };
}

/** Number of cantrips and spells known/prepared is class content; this helper covers prepared casters. */
export function preparedSpellCount(abilityMod: number, classLevel: number, half = false): number {
  return Math.max(1, abilityMod + (half ? Math.floor(classLevel / 2) : classLevel));
}
