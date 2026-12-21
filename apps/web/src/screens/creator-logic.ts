import {
  ABILITIES,
  STANDARD_ARRAY,
  type Ability,
  type AbilityScores,
  type Character,
  type ClassDef,
  type Ruleset,
  type Skill,
  type TokenStyle,
} from "@dnd/rules-engine";
import { CLASS_SIGIL } from "../components/Sigil";

export type Method = "standard" | "pointBuy" | "rolled";

export interface Draft {
  raceId?: string;
  classId?: string;
  backgroundId?: string;
  method: Method;
  /** For standard/rolled: the pool of values and which pool slot each ability uses. */
  pool: number[];
  slots: Record<Ability, number>;
  pointBuy: AbilityScores;
  rolledDetail?: { faces: number[]; dropped: number }[];
  chosenAbilityBonuses: Partial<AbilityScores>;
  chosenSkills: Skill[];
  kitId?: string;
  name: string;
  alignment: string;
  token?: TokenStyle;
  details: NonNullable<Character["details"]>;
}

export const ALIGNMENTS = [
  "Lawful Good",
  "Neutral Good",
  "Chaotic Good",
  "Lawful Neutral",
  "True Neutral",
  "Chaotic Neutral",
  "Lawful Evil",
  "Neutral Evil",
  "Chaotic Evil",
  "Unaligned",
];

const identitySlots = (): Record<Ability, number> =>
  Object.fromEntries(ABILITIES.map((a, i) => [a, i])) as Record<Ability, number>;

export function emptyDraft(): Draft {
  return {
    method: "standard",
    pool: [...STANDARD_ARRAY],
    slots: identitySlots(),
    pointBuy: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
    chosenAbilityBonuses: {},
    chosenSkills: [],
    name: "",
    alignment: "True Neutral",
    details: {},
  };
}

/** Class priority order: primary abilities, then CON, then saves, then the rest. */
export function abilityPriority(k?: ClassDef): Ability[] {
  if (!k) return [...ABILITIES];
  const order: Ability[] = [];
  const add = (a: Ability) => !order.includes(a) && order.push(a);
  k.primaryAbilities.forEach(add);
  add("con");
  k.savingThrows.forEach(add);
  (["dex", "wis", "str", "cha", "int"] as Ability[]).forEach(add);
  return order;
}

/** Assign the highest pool values to the class's most important abilities. */
export function suggestedSlots(pool: number[], k?: ClassDef): Record<Ability, number> {
  const byValue = pool.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const order = abilityPriority(k);
  return Object.fromEntries(order.map((a, rank) => [a, byValue[rank]!.i])) as Record<
    Ability,
    number
  >;
}

export function suggestedPointBuy(k?: ClassDef): AbilityScores {
  const values = [15, 14, 13, 12, 10, 8];
  const order = abilityPriority(k);
  return Object.fromEntries(order.map((a, i) => [a, values[i]!])) as AbilityScores;
}

/** Assigning a slot to an ability swaps with whichever ability had it. */
export function assignSlot(
  slots: Record<Ability, number>,
  ability: Ability,
  slot: number,
): Record<Ability, number> {
  const holder = ABILITIES.find((a) => slots[a] === slot);
  const next = { ...slots, [ability]: slot };
  if (holder && holder !== ability) next[holder] = slots[ability];
  return next;
}

export function baseScores(d: Draft): AbilityScores {
  if (d.method === "pointBuy") return d.pointBuy;
  return Object.fromEntries(ABILITIES.map((a) => [a, d.pool[d.slots[a]] ?? 8])) as AbilityScores;
}

export function defaultToken(classId?: string): TokenStyle {
  return { sigil: (classId && CLASS_SIGIL[classId]) || "star", color: "#8c1c13", frame: "gilded" };
}

export function draftToCharacter(d: Draft, rules: Ruleset, id: string): Character {
  const klass = d.classId ? rules.classes[d.classId] : undefined;
  const bg = d.backgroundId ? rules.backgrounds[d.backgroundId] : undefined;
  const kit = klass?.equipmentKits.find((k) => k.id === d.kitId) ?? klass?.equipmentKits[0];
  const items = [...(kit?.items ?? []), ...(bg?.equipment ?? [])];
  const merged = new Map<string, number>();
  for (const i of items) merged.set(i.item, (merged.get(i.item) ?? 0) + (i.qty ?? 1));

  // Auto-equip: best body armour, a shield, and the first weapon.
  let armorDone = false;
  let shieldDone = false;
  let weaponDone = false;
  const equipment = [...merged.entries()].map(([item, qty]) => {
    const def = rules.items[item];
    let equipped = false;
    if (def?.type === "armor" && def.category !== "shield" && !armorDone)
      equipped = armorDone = true;
    else if (def?.type === "armor" && def.category === "shield" && !shieldDone)
      equipped = shieldDone = true;
    else if (def?.type === "weapon" && !weaponDone) equipped = weaponDone = true;
    return { item, qty, ...(equipped ? { equipped } : {}) };
  });

  const bonuses = Object.fromEntries(Object.entries(d.chosenAbilityBonuses).filter(([, v]) => v));
  return {
    id,
    name: d.name.trim(),
    level: 1,
    raceId: d.raceId ?? "",
    classId: d.classId ?? "",
    backgroundId: d.backgroundId ?? "",
    abilityMethod: d.method,
    baseScores: baseScores(d),
    ...(Object.keys(bonuses).length ? { chosenAbilityBonuses: bonuses } : {}),
    chosenSkills: d.chosenSkills,
    equipment,
    gold: bg?.gold ?? 0,
    alignment: d.alignment,
    token: d.token ?? defaultToken(d.classId),
    details: d.details,
    xp: 0,
    createdAt: new Date().toISOString(),
  };
}

export function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .slice(0, 2)
    .join("");
}
