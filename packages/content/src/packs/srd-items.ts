import type { ContentPackInput } from "../schema.js";

type ItemIn = NonNullable<ContentPackInput["items"]>[number];

const w = (
  id: string,
  name: string,
  category: "simple" | "martial",
  range: "melee" | "ranged",
  damage: string,
  damageType: string,
  properties: string[] = [],
  extra: Record<string, unknown> = {},
): ItemIn =>
  ({
    id,
    name,
    type: "weapon",
    category,
    range,
    damage,
    damageType,
    properties,
    ...extra,
  }) as ItemIn;

/** SRD 5.1 weapons table (mechanics only). */
export const weapons: ItemIn[] = [
  w("club", "Club", "simple", "melee", "1d4", "bludgeoning", ["light"]),
  w("dagger", "Dagger", "simple", "melee", "1d4", "piercing", ["finesse", "light", "thrown"], {
    rangeFt: [20, 60],
  }),
  w("greatclub", "Greatclub", "simple", "melee", "1d8", "bludgeoning", ["two-handed"]),
  w("handaxe", "Handaxe", "simple", "melee", "1d6", "slashing", ["light", "thrown"], {
    rangeFt: [20, 60],
  }),
  w("javelin", "Javelin", "simple", "melee", "1d6", "piercing", ["thrown"], { rangeFt: [30, 120] }),
  w("light-hammer", "Light Hammer", "simple", "melee", "1d4", "bludgeoning", ["light", "thrown"], {
    rangeFt: [20, 60],
  }),
  w("mace", "Mace", "simple", "melee", "1d6", "bludgeoning"),
  w("quarterstaff", "Quarterstaff", "simple", "melee", "1d6", "bludgeoning", ["versatile"], {
    versatileDamage: "1d8",
  }),
  w("sickle", "Sickle", "simple", "melee", "1d4", "slashing", ["light"]),
  w("spear", "Spear", "simple", "melee", "1d6", "piercing", ["thrown", "versatile"], {
    rangeFt: [20, 60],
    versatileDamage: "1d8",
  }),
  w(
    "light-crossbow",
    "Light Crossbow",
    "simple",
    "ranged",
    "1d8",
    "piercing",
    ["ammunition", "loading", "two-handed"],
    { rangeFt: [80, 320] },
  ),
  w("dart", "Dart", "simple", "ranged", "1d4", "piercing", ["finesse", "thrown"], {
    rangeFt: [20, 60],
  }),
  w("shortbow", "Shortbow", "simple", "ranged", "1d6", "piercing", ["ammunition", "two-handed"], {
    rangeFt: [80, 320],
  }),
  w("sling", "Sling", "simple", "ranged", "1d4", "bludgeoning", ["ammunition"], {
    rangeFt: [30, 120],
  }),
  w("battleaxe", "Battleaxe", "martial", "melee", "1d8", "slashing", ["versatile"], {
    versatileDamage: "1d10",
  }),
  w("flail", "Flail", "martial", "melee", "1d8", "bludgeoning"),
  w("glaive", "Glaive", "martial", "melee", "1d10", "slashing", ["heavy", "reach", "two-handed"]),
  w("greataxe", "Greataxe", "martial", "melee", "1d12", "slashing", ["heavy", "two-handed"]),
  w("greatsword", "Greatsword", "martial", "melee", "2d6", "slashing", ["heavy", "two-handed"]),
  w("halberd", "Halberd", "martial", "melee", "1d10", "slashing", ["heavy", "reach", "two-handed"]),
  w("lance", "Lance", "martial", "melee", "1d12", "piercing", ["reach", "special"]),
  w("longsword", "Longsword", "martial", "melee", "1d8", "slashing", ["versatile"], {
    versatileDamage: "1d10",
  }),
  w("maul", "Maul", "martial", "melee", "2d6", "bludgeoning", ["heavy", "two-handed"]),
  w("morningstar", "Morningstar", "martial", "melee", "1d8", "piercing"),
  w("pike", "Pike", "martial", "melee", "1d10", "piercing", ["heavy", "reach", "two-handed"]),
  w("rapier", "Rapier", "martial", "melee", "1d8", "piercing", ["finesse"]),
  w("scimitar", "Scimitar", "martial", "melee", "1d6", "slashing", ["finesse", "light"]),
  w("shortsword", "Shortsword", "martial", "melee", "1d6", "piercing", ["finesse", "light"]),
  w("trident", "Trident", "martial", "melee", "1d6", "piercing", ["thrown", "versatile"], {
    rangeFt: [20, 60],
    versatileDamage: "1d8",
  }),
  w("war-pick", "War Pick", "martial", "melee", "1d8", "piercing"),
  w("warhammer", "Warhammer", "martial", "melee", "1d8", "bludgeoning", ["versatile"], {
    versatileDamage: "1d10",
  }),
  w("whip", "Whip", "martial", "melee", "1d4", "slashing", ["finesse", "reach"]),
  w("blowgun", "Blowgun", "martial", "ranged", "1", "piercing", ["ammunition", "loading"], {
    rangeFt: [25, 100],
  }),
  w(
    "hand-crossbow",
    "Hand Crossbow",
    "martial",
    "ranged",
    "1d6",
    "piercing",
    ["ammunition", "light", "loading"],
    { rangeFt: [30, 120] },
  ),
  w(
    "heavy-crossbow",
    "Heavy Crossbow",
    "martial",
    "ranged",
    "1d10",
    "piercing",
    ["ammunition", "heavy", "loading", "two-handed"],
    { rangeFt: [100, 400] },
  ),
  w(
    "longbow",
    "Longbow",
    "martial",
    "ranged",
    "1d8",
    "piercing",
    ["ammunition", "heavy", "two-handed"],
    { rangeFt: [150, 600] },
  ),
  w("net", "Net", "martial", "ranged", "0", "bludgeoning", ["special", "thrown"], {
    rangeFt: [5, 15],
  }),
];

const a = (
  id: string,
  name: string,
  category: "light" | "medium" | "heavy" | "shield",
  ac: number,
  extra: Record<string, unknown> = {},
): ItemIn => ({ id, name, type: "armor", category, ac, ...extra }) as ItemIn;

/** SRD 5.1 armour table. */
export const armor: ItemIn[] = [
  a("padded", "Padded Armor", "light", 11, { stealthDisadvantage: true }),
  a("leather", "Leather Armor", "light", 11),
  a("studded-leather", "Studded Leather", "light", 12),
  a("hide", "Hide Armor", "medium", 12, { dexCap: 2 }),
  a("chain-shirt", "Chain Shirt", "medium", 13, { dexCap: 2 }),
  a("scale-mail", "Scale Mail", "medium", 14, { dexCap: 2, stealthDisadvantage: true }),
  a("breastplate", "Breastplate", "medium", 14, { dexCap: 2 }),
  a("half-plate", "Half Plate", "medium", 15, { dexCap: 2, stealthDisadvantage: true }),
  a("ring-mail", "Ring Mail", "heavy", 14, { dexCap: 0, stealthDisadvantage: true }),
  a("chain-mail", "Chain Mail", "heavy", 16, {
    dexCap: 0,
    strengthRequirement: 13,
    stealthDisadvantage: true,
  }),
  a("splint", "Splint Armor", "heavy", 17, {
    dexCap: 0,
    strengthRequirement: 15,
    stealthDisadvantage: true,
  }),
  a("plate", "Plate Armor", "heavy", 18, {
    dexCap: 0,
    strengthRequirement: 15,
    stealthDisadvantage: true,
  }),
  a("shield", "Shield", "shield", 2),
];

const g = (id: string, name: string, description?: string): ItemIn =>
  ({ id, name, type: "gear", ...(description ? { description } : {}) }) as ItemIn;

export const gear: ItemIn[] = [
  g("arrows-20", "Arrows (20)"),
  g("bolts-20", "Crossbow Bolts (20)"),
  g(
    "explorers-pack",
    "Explorer's Pack",
    "Backpack, bedroll, mess kit, tinderbox, torches, rations and a waterskin.",
  ),
  g(
    "dungeoneers-pack",
    "Dungeoneer's Pack",
    "Backpack, crowbar, hammer, pitons, torches, tinderbox, rations, waterskin and rope.",
  ),
  g(
    "priests-pack",
    "Priest's Pack",
    "Backpack, blanket, candles, tinderbox, alms box, incense, censer, vestments and rations.",
  ),
  g(
    "scholars-pack",
    "Scholar's Pack",
    "Backpack, book of lore, ink, quill, parchment, sand and a small knife.",
  ),
  g(
    "burglars-pack",
    "Burglar's Pack",
    "Backpack, ball bearings, string, bell, candles, crowbar, lantern, oil, rations and rope.",
  ),
  g(
    "entertainers-pack",
    "Entertainer's Pack",
    "Backpack, bedroll, costumes, candles, rations, waterskin and a disguise kit.",
  ),
  g(
    "diplomats-pack",
    "Diplomat's Pack",
    "Chest, map cases, fine clothes, ink, quill, lamp, oil, paper, perfume, sealing wax and soap.",
  ),
  g("holy-symbol", "Holy Symbol"),
  g("arcane-focus", "Arcane Focus"),
  g("druidic-focus", "Druidic Focus"),
  g("component-pouch", "Component Pouch"),
  g("spellbook", "Spellbook"),
  g("thieves-tools", "Thieves' Tools"),
  g("lute", "Lute"),
  g("prayer-book", "Prayer Book"),
  g("incense-5", "Incense (5 sticks)"),
  g("vestments", "Vestments"),
  g("common-clothes", "Common Clothes"),
  g("fine-clothes", "Fine Clothes"),
  g("travelers-clothes", "Traveler's Clothes"),
  g("belt-pouch", "Belt Pouch"),
  g("bedroll", "Bedroll"),
  g("rope-50", "Hempen Rope (50 ft)"),
  g("torch", "Torch"),
  g("map-case", "Map Case"),
  g("ink-and-quill", "Ink and Quill"),
  g("trinket", "Curious Trinket"),
  g("whetstone", "Whetstone"),
  g("herbalism-kit", "Herbalism Kit"),
  g("hunting-trap", "Hunting Trap"),
  g("signet-ring", "Signet Ring"),
];
