import type { ContentPackInput } from "../schema.js";

type RaceIn = NonNullable<ContentPackInput["races"]>[number];

/**
 * SRD 5.1 races (subraces flattened). Rules mechanics come from the SRD;
 * the summaries and trait descriptions are written fresh for this project.
 */
export const races: RaceIn[] = [
  {
    id: "hill-dwarf",
    name: "Hill Dwarf",
    summary: "Stout folk of stone halls and long memory, hardy beyond their size.",
    size: "Medium",
    speed: 25,
    abilityBonuses: { con: 2, wis: 1 },
    darkvision: 60,
    languages: ["Common", "Dwarvish"],
    weaponProficiencies: ["battleaxe", "handaxe", "light-hammer", "warhammer"],
    resistances: ["poison"],
    ignoresArmorSpeedPenalty: true,
    hpPerLevel: 1,
    traits: [
      {
        name: "Darkvision",
        description:
          "You see in dim light within 60 feet as if it were bright, and in darkness as if it were dim.",
      },
      {
        name: "Dwarven Resilience",
        description: "Advantage on saves against poison, and resistance to poison damage.",
      },
      {
        name: "Dwarven Combat Training",
        description: "Proficient with battleaxe, handaxe, light hammer and warhammer.",
      },
      {
        name: "Stonecunning",
        description:
          "When recalling the history of stonework, you add double your proficiency bonus.",
      },
      {
        name: "Dwarven Toughness",
        description: "Your hit point maximum rises by 1, and by 1 more every level.",
      },
      { name: "Sturdy Stride", description: "Heavy armour never slows you." },
    ],
  },
  {
    id: "high-elf",
    name: "High Elf",
    summary: "Graceful and long-lived, steeped in old magic and older grudges.",
    size: "Medium",
    speed: 30,
    abilityBonuses: { dex: 2, int: 1 },
    darkvision: 60,
    languages: ["Common", "Elvish"],
    extraLanguages: 1,
    skillProficiencies: ["perception"],
    weaponProficiencies: ["longsword", "shortsword", "shortbow", "longbow"],
    traits: [
      {
        name: "Darkvision",
        description:
          "You see in dim light within 60 feet as if it were bright, and in darkness as if it were dim.",
      },
      { name: "Keen Senses", description: "Proficiency in Perception." },
      {
        name: "Fey Ancestry",
        description: "Advantage on saves against being charmed; magic can't put you to sleep.",
      },
      {
        name: "Trance",
        description:
          "Four hours of meditation gives you the rest others need eight hours of sleep for.",
      },
      {
        name: "Elf Weapon Training",
        description: "Proficient with longsword, shortsword, shortbow and longbow.",
      },
      {
        name: "Cantrip",
        description: "You know one wizard cantrip of your choice, cast with Intelligence.",
      },
    ],
  },
  {
    id: "lightfoot-halfling",
    name: "Lightfoot Halfling",
    summary: "Small, quick and lucky, easily overlooked until it matters.",
    size: "Small",
    speed: 25,
    abilityBonuses: { dex: 2, cha: 1 },
    languages: ["Common", "Halfling"],
    traits: [
      {
        name: "Lucky",
        description:
          "When you roll a natural 1 on an attack, check or save, you can reroll and keep the new roll.",
      },
      { name: "Brave", description: "Advantage on saves against being frightened." },
      {
        name: "Halfling Nimbleness",
        description: "You can move through the space of any creature larger than you.",
      },
      {
        name: "Naturally Stealthy",
        description:
          "You can try to hide even when only obscured by a creature at least one size larger.",
      },
    ],
  },
  {
    id: "human",
    name: "Human",
    summary: "Ambitious, adaptable and everywhere, burning bright in their short years.",
    size: "Medium",
    speed: 30,
    abilityBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
    languages: ["Common"],
    extraLanguages: 1,
    traits: [{ name: "Versatile", description: "Every ability score rises by 1." }],
  },
  {
    id: "dragonborn",
    name: "Dragonborn",
    summary: "Proud scions of dragonkind, with elemental breath and a fierce code of honour.",
    size: "Medium",
    speed: 30,
    abilityBonuses: { str: 2, cha: 1 },
    languages: ["Common", "Draconic"],
    traits: [
      {
        name: "Draconic Ancestry",
        description:
          "Choose a dragon lineage; it sets your breath weapon's shape and damage type, and your resistance.",
      },
      {
        name: "Breath Weapon",
        description:
          "Once per short rest, exhale destructive energy (2d6, rising with level). Targets make a save (DC 8 + CON + proficiency) for half.",
      },
      { name: "Damage Resistance", description: "Resistance to the damage type of your ancestry." },
    ],
  },
  {
    id: "rock-gnome",
    name: "Rock Gnome",
    summary: "Endlessly curious tinkerers with quick minds and clever hands.",
    size: "Small",
    speed: 25,
    abilityBonuses: { int: 2, con: 1 },
    darkvision: 60,
    languages: ["Common", "Gnomish"],
    traits: [
      {
        name: "Darkvision",
        description:
          "You see in dim light within 60 feet as if it were bright, and in darkness as if it were dim.",
      },
      {
        name: "Gnome Cunning",
        description: "Advantage on Intelligence, Wisdom and Charisma saves against magic.",
      },
      {
        name: "Artificer's Lore",
        description:
          "Double proficiency on History checks about magic items, alchemy or technology.",
      },
      {
        name: "Tinker",
        description:
          "With tinker's tools you can build small clockwork toys, fire starters and music boxes.",
      },
    ],
  },
  {
    id: "half-elf",
    name: "Half-Elf",
    summary: "Walking between two worlds, charming, versatile and hard to pin down.",
    size: "Medium",
    speed: 30,
    abilityBonuses: { cha: 2 },
    abilityChoice: { count: 2, amount: 1, exclude: ["cha"] },
    darkvision: 60,
    languages: ["Common", "Elvish"],
    extraLanguages: 1,
    skillChoices: { count: 2 },
    traits: [
      {
        name: "Darkvision",
        description:
          "You see in dim light within 60 feet as if it were bright, and in darkness as if it were dim.",
      },
      {
        name: "Fey Ancestry",
        description: "Advantage on saves against being charmed; magic can't put you to sleep.",
      },
      { name: "Skill Versatility", description: "Proficiency in two skills of your choice." },
    ],
  },
  {
    id: "half-orc",
    name: "Half-Orc",
    summary: "Formidable and enduring, carrying the fury of orcish blood.",
    size: "Medium",
    speed: 30,
    abilityBonuses: { str: 2, con: 1 },
    darkvision: 60,
    languages: ["Common", "Orc"],
    skillProficiencies: ["intimidation"],
    traits: [
      {
        name: "Darkvision",
        description:
          "You see in dim light within 60 feet as if it were bright, and in darkness as if it were dim.",
      },
      { name: "Menacing", description: "Proficiency in Intimidation." },
      {
        name: "Relentless Endurance",
        description:
          "Once per long rest, when you drop to 0 HP but don't die outright, drop to 1 HP instead.",
      },
      {
        name: "Savage Attacks",
        description:
          "On a melee critical hit, roll one of the weapon's damage dice once more and add it.",
      },
    ],
  },
  {
    id: "tiefling",
    name: "Tiefling",
    summary: "Marked by an infernal bloodline, met with suspicion and quick to prove it wrong.",
    size: "Medium",
    speed: 30,
    abilityBonuses: { int: 1, cha: 2 },
    darkvision: 60,
    languages: ["Common", "Infernal"],
    resistances: ["fire"],
    traits: [
      {
        name: "Darkvision",
        description:
          "You see in dim light within 60 feet as if it were bright, and in darkness as if it were dim.",
      },
      { name: "Hellish Resistance", description: "Resistance to fire damage." },
      {
        name: "Infernal Legacy",
        description:
          "You know Thaumaturgy; later you gain Hellish Rebuke (level 3) and Darkness (level 5), once per long rest each, cast with Charisma.",
      },
    ],
  },
];
