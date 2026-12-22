import { z } from "zod";
import { campaignBookSchema } from "./campaign.js";
import {
  CONDITIONS,
  SPELL_SCHOOLS,
  type Spell,
  type Monster,
  ABILITIES,
  SKILLS,
  DAMAGE_TYPES,
  type Race,
  type ClassDef,
  type Background,
  type Item,
  type Skill,
} from "@dnd/rules-engine";

const ability = z.enum(ABILITIES);
const skill = z.enum(SKILLS as [Skill, ...Skill[]]);
const damageType = z.enum(DAMAGE_TYPES);
const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "ids are lowercase-kebab-case");
const partialScores = z.partialRecord(ability, z.number().int());
const trait = z.object({ name: z.string().min(1), description: z.string() });
const armorCategory = z.enum(["light", "medium", "heavy", "shield"]);
const qtyItem = z.object({ item: id, qty: z.number().int().positive().optional() });

export const raceSchema = z.object({
  id,
  name: z.string().min(1),
  summary: z.string(),
  size: z.enum(["Small", "Medium"]),
  speed: z.number().int().positive(),
  abilityBonuses: partialScores,
  abilityChoice: z
    .object({
      count: z.number().int().positive(),
      amount: z.number().int(),
      exclude: z.array(ability).optional(),
    })
    .optional(),
  darkvision: z.number().int().optional(),
  languages: z.array(z.string()),
  extraLanguages: z.number().int().optional(),
  skillProficiencies: z.array(skill).optional(),
  skillChoices: z.object({ count: z.number().int(), from: z.array(skill).optional() }).optional(),
  weaponProficiencies: z.array(id).optional(),
  armorProficiencies: z.array(armorCategory).optional(),
  resistances: z.array(damageType).optional(),
  ignoresArmorSpeedPenalty: z.boolean().optional(),
  hpPerLevel: z.number().int().optional(),
  traits: z.array(trait),
});

export const classSchema = z.object({
  id,
  name: z.string().min(1),
  summary: z.string(),
  hitDie: z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
  primaryAbilities: z.array(ability).min(1),
  savingThrows: z.array(ability).length(2),
  armorProficiencies: z.array(armorCategory),
  weaponProficiencies: z.array(z.string()),
  toolProficiencies: z.array(z.string()).optional(),
  skillChoices: z.object({
    count: z.number().int().positive(),
    from: z.union([z.array(skill), z.literal("any")]),
  }),
  spellcasting: z.object({ ability, progression: z.enum(["full", "half", "pact"]) }).optional(),
  unarmoredDefense: ability.optional(),
  unarmoredDefenseAllowsShield: z.boolean().optional(),
  subclassLevel: z.number().int().min(1).max(20),
  subclassName: z.string(),
  subclasses: z.array(z.object({ id, name: z.string(), summary: z.string() })),
  features: z.array(trait.extend({ level: z.number().int().min(1).max(20) })),
  equipmentKits: z.array(z.object({ id, label: z.string(), items: z.array(qtyItem) })).min(1),
});

export const backgroundSchema = z.object({
  id,
  name: z.string().min(1),
  summary: z.string(),
  skillProficiencies: z.array(skill),
  toolProficiencies: z.array(z.string()).optional(),
  extraLanguages: z.number().int().optional(),
  equipment: z.array(qtyItem),
  gold: z.number().nonnegative(),
  feature: trait,
  suggestedTraits: z.array(z.string()).optional(),
});

const itemBase = {
  id,
  name: z.string().min(1),
  cost: z.string().optional(),
  weight: z.number().optional(),
  description: z.string().optional(),
};
const dice = z.string().regex(/^\d+d\d+$|^\d+$/, "damage like 1d8");
export const itemSchema = z.discriminatedUnion("type", [
  z.object({
    ...itemBase,
    type: z.literal("weapon"),
    category: z.enum(["simple", "martial"]),
    range: z.enum(["melee", "ranged"]),
    damage: dice,
    damageType,
    properties: z.array(
      z.enum([
        "ammunition",
        "finesse",
        "heavy",
        "light",
        "loading",
        "reach",
        "special",
        "thrown",
        "two-handed",
        "versatile",
      ]),
    ),
    versatileDamage: dice.optional(),
    rangeFt: z.tuple([z.number(), z.number()]).optional(),
  }),
  z.object({
    ...itemBase,
    type: z.literal("armor"),
    category: armorCategory,
    ac: z.number().int(),
    dexCap: z.number().int().optional(),
    strengthRequirement: z.number().int().optional(),
    stealthDisadvantage: z.boolean().optional(),
  }),
  z.object({ ...itemBase, type: z.literal("gear") }),
]);

const spellEffect = z.object({
  area: z.number().int().positive().optional(),
  kind: z.enum(["attack", "save", "heal", "auto", "utility"]),
  dice: z.string().optional(),
  damageType: damageType.optional(),
  save: ability.optional(),
  onSave: z.enum(["half", "none"]).optional(),
  addModifier: z.boolean().optional(),
  cantripScaling: z.boolean().optional(),
  perSlot: z.string().optional(),
  count: z.number().int().optional(),
  countPerSlot: z.number().int().optional(),
  conditions: z.array(z.enum(CONDITIONS)).optional(),
});

export const spellSchema = z.object({
  id,
  name: z.string().min(1),
  level: z.number().int().min(0).max(9),
  school: z.enum(SPELL_SCHOOLS),
  castingTime: z.string(),
  range: z.string(),
  components: z.string(),
  duration: z.string(),
  concentration: z.boolean().optional(),
  ritual: z.boolean().optional(),
  classes: z.array(id),
  description: z.string(),
  higherLevels: z.string().optional(),
  effect: spellEffect.optional(),
});

const monsterAction = z.object({
  name: z.string(),
  description: z.string().optional(),
  attackBonus: z.number().int().optional(),
  damage: z.string().optional(),
  damageType: damageType.optional(),
  reach: z.string().optional(),
  save: z
    .object({ ability, dc: z.number().int(), onSave: z.enum(["half", "none"]).optional() })
    .optional(),
  recharge: z.string().optional(),
});

export const monsterSchema = z.object({
  id,
  name: z.string().min(1),
  size: z.enum(["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"]),
  type: z.string(),
  alignment: z.string(),
  ac: z.number().int(),
  acNote: z.string().optional(),
  hp: z.string(),
  speed: z.string(),
  scores: z.object({
    str: z.number(),
    dex: z.number(),
    con: z.number(),
    int: z.number(),
    wis: z.number(),
    cha: z.number(),
  }),
  savingThrows: partialScores.optional(),
  skills: z.record(z.string(), z.number()).optional(),
  resistances: z.array(damageType).optional(),
  immunities: z.array(damageType).optional(),
  vulnerabilities: z.array(damageType).optional(),
  conditionImmunities: z.array(z.enum(CONDITIONS)).optional(),
  senses: z.string(),
  languages: z.string(),
  cr: z.string(),
  traits: z.array(trait).optional(),
  actions: z.array(monsterAction),
  summary: z.string().optional(),
});

export const PACK_FORMAT = "dnd-digital-pack";

export const packSchema = z.object({
  format: z.literal(PACK_FORMAT),
  formatVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9][a-z0-9.-]*$/, "pack ids are lowercase, e.g. my-homebrew"),
  name: z.string().min(1),
  version: z.string().default("1.0.0"),
  author: z.string().optional(),
  description: z.string().optional(),
  license: z.string().optional(),
  /** Shown in the app's credits page. Required for CC-BY content. */
  attribution: z.string().optional(),
  races: z.array(raceSchema).default([]),
  classes: z.array(classSchema).default([]),
  backgrounds: z.array(backgroundSchema).default([]),
  items: z.array(itemSchema).default([]),
  spells: z.array(spellSchema).default([]),
  monsters: z.array(monsterSchema).default([]),
  conditions: z.record(z.string(), z.string()).default({}),
  /** Adventure books the DM can run. */
  campaigns: z.array(campaignBookSchema).default([]),
});

export type ContentPack = z.infer<typeof packSchema>;
export type ContentPackInput = z.input<typeof packSchema>;

// Compile-time guarantees that the schemas produce engine-compatible objects (minus `source`).
type Assert<T extends true> = T;
type Fits<A, B> = A extends B ? true : false;
export type _RaceFits = Assert<Fits<z.infer<typeof raceSchema>, Omit<Race, "source">>>;
export type _ClassFits = Assert<Fits<z.infer<typeof classSchema>, Omit<ClassDef, "source">>>;
export type _BackgroundFits = Assert<
  Fits<z.infer<typeof backgroundSchema>, Omit<Background, "source">>
>;
export type _ItemFits = Assert<
  Fits<
    z.infer<typeof itemSchema>,
    Item extends infer I ? (I extends unknown ? Omit<I, "source"> : never) : never
  >
>;
export type _SpellFits = Assert<Fits<z.infer<typeof spellSchema>, Omit<Spell, "source">>>;
export type _MonsterFits = Assert<Fits<z.infer<typeof monsterSchema>, Omit<Monster, "source">>>;
