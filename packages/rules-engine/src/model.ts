/**
 * Content model: the shape of races, classes, backgrounds and items.
 * The engine owns these types; @dnd/content validates packs against them.
 * Nothing here contains game text, so the engine stays content-agnostic.
 */
import type { Ability, AbilityScores } from "./abilities.js";
import type { Skill } from "./skills.js";
import type { DamageType } from "./hitpoints.js";
import type { Spell } from "./spells.js";
import type { Monster } from "./monsters.js";

export type Id = string;

export interface SourceRef {
  /** Pack id this entry came from, e.g. "srd-5.1". */
  pack: string;
  attribution?: string;
}

export interface Trait {
  name: string;
  description: string;
}

export interface Race {
  id: Id;
  name: string;
  source: SourceRef;
  /** Short flavour line shown on the selection card. */
  summary: string;
  size: "Small" | "Medium";
  speed: number;
  abilityBonuses: Partial<AbilityScores>;
  /** e.g. half-elf: +1 to two abilities of the player's choice. */
  abilityChoice?: { count: number; amount: number; exclude?: Ability[] };
  darkvision?: number;
  languages: string[];
  extraLanguages?: number;
  skillProficiencies?: Skill[];
  skillChoices?: { count: number; from?: Skill[] };
  weaponProficiencies?: Id[];
  armorProficiencies?: ArmorCategory[];
  resistances?: DamageType[];
  /** Heavy armour's strength requirement doesn't reduce speed (dwarves). */
  ignoresArmorSpeedPenalty?: boolean;
  /** Extra max HP per level (e.g. dwarven toughness). */
  hpPerLevel?: number;
  traits: Trait[];
}

export type ArmorCategory = "light" | "medium" | "heavy" | "shield";
export type WeaponCategory = "simple" | "martial";

export interface ClassFeature extends Trait {
  level: number;
}

export interface EquipmentKit {
  id: Id;
  label: string;
  items: { item: Id; qty?: number }[];
}

export interface ClassDef {
  id: Id;
  name: string;
  source: SourceRef;
  summary: string;
  hitDie: 6 | 8 | 10 | 12;
  primaryAbilities: Ability[];
  savingThrows: Ability[];
  armorProficiencies: ArmorCategory[];
  /** "simple", "martial", or specific weapon ids. */
  weaponProficiencies: (WeaponCategory | Id)[];
  toolProficiencies?: string[];
  skillChoices: { count: number; from: Skill[] | "any" };
  spellcasting?: { ability: Ability; progression: "full" | "half" | "pact" };
  /** Ability added to 10 + DEX when wearing no armour (barbarian CON, monk WIS). */
  unarmoredDefense?: Ability;
  unarmoredDefenseAllowsShield?: boolean;
  subclassLevel: number;
  subclassName: string;
  subclasses: { id: Id; name: string; summary: string }[];
  features: ClassFeature[];
  equipmentKits: EquipmentKit[];
}

export interface Background {
  id: Id;
  name: string;
  source: SourceRef;
  summary: string;
  skillProficiencies: Skill[];
  toolProficiencies?: string[];
  extraLanguages?: number;
  equipment: { item: Id; qty?: number }[];
  gold: number;
  feature: Trait;
  suggestedTraits?: string[];
}

export type WeaponProperty =
  | "ammunition"
  | "finesse"
  | "heavy"
  | "light"
  | "loading"
  | "reach"
  | "special"
  | "thrown"
  | "two-handed"
  | "versatile";

interface ItemBase {
  id: Id;
  name: string;
  source: SourceRef;
  cost?: string;
  weight?: number;
  description?: string;
}
export interface Weapon extends ItemBase {
  type: "weapon";
  category: WeaponCategory;
  range: "melee" | "ranged";
  damage: string;
  damageType: DamageType;
  properties: WeaponProperty[];
  versatileDamage?: string;
  /** normal/long range in feet, for ranged and thrown weapons. */
  rangeFt?: [number, number];
}
export interface Armor extends ItemBase {
  type: "armor";
  category: ArmorCategory;
  /** Base AC, or the bonus for shields. */
  ac: number;
  /** Max DEX bonus. undefined = unlimited (light), 2 = medium, 0 = heavy. */
  dexCap?: number;
  strengthRequirement?: number;
  stealthDisadvantage?: boolean;
}
export interface Gear extends ItemBase {
  type: "gear";
}
export type Item = Weapon | Armor | Gear;

/** All content the engine needs to derive a sheet. */
export interface Ruleset {
  races: Record<Id, Race>;
  classes: Record<Id, ClassDef>;
  backgrounds: Record<Id, Background>;
  items: Record<Id, Item>;
  spells: Record<Id, Spell>;
  monsters: Record<Id, Monster>;
  /** Rules text for conditions, keyed by condition name. */
  conditions: Record<string, string>;
}
