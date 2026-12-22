/**
 * Six heroes made and packed, so a new player can sit down and play at once.
 * Original characters, built only from SRD 5.1 rules and the packs shipped here.
 */
import type { Character } from "@dnd/rules-engine";

export interface ReadyHero {
  /** One line on what they are like to play. */
  pitch: string;
  character: Character;
}

const base = { level: 3, abilityMethod: "standard" as const, gold: 15 };
const on = (item: string) => ({ item, qty: 1, equipped: true });
const some = (item: string, qty = 1) => ({ item, qty });

export const READY_HEROES: ReadyHero[] = [
  {
    pitch: "Stands in front. Hard to hurt, and hits back.",
    character: {
      ...base,
      id: "ready-maren",
      name: "Maren Holt",
      raceId: "human",
      classId: "fighter",
      subclassId: "champion",
      backgroundId: "lamplighter",
      baseScores: { str: 15, dex: 12, con: 14, int: 8, wis: 13, cha: 10 },
      chosenSkills: ["athletics", "survival"],
      equipment: [
        on("chain-mail"),
        on("shield"),
        on("longsword"),
        some("light-crossbow"),
        some("bolts-20"),
        some("potion-of-healing", 2),
        some("rope-50"),
      ],
      alignment: "Neutral Good",
      details: {
        personality: "Checks every exit first, then the kitchen.",
        bonds: "Kept the lamps lit in a town that is not there any more.",
      },
    },
  },
  {
    pitch: "Rages, charges, and ends arguments with an axe.",
    character: {
      ...base,
      id: "ready-orsk",
      name: "Orsk Redbarrow",
      raceId: "half-orc",
      classId: "barbarian",
      subclassId: "berserker",
      backgroundId: "acolyte",
      baseScores: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
      chosenSkills: ["athletics", "survival"],
      equipment: [
        on("greataxe"),
        some("javelin", 4),
        some("potion-of-healing", 2),
        some("bedroll"),
        some("rations", 5),
      ],
      alignment: "Chaotic Good",
      details: {
        personality: "Gentle with animals and children. Nothing else.",
        bonds: "Raised by the priests who found him on their step.",
      },
    },
  },
  {
    pitch: "Sneaks, picks locks, and strikes where it hurts.",
    character: {
      ...base,
      id: "ready-pip",
      name: "Pip Underleaf",
      raceId: "lightfoot-halfling",
      classId: "rogue",
      subclassId: "thief",
      backgroundId: "acolyte",
      baseScores: { str: 8, dex: 15, con: 13, int: 14, wis: 12, cha: 10 },
      chosenSkills: ["stealth", "sleightOfHand", "investigation", "deception"],
      equipment: [
        on("leather"),
        on("rapier"),
        some("shortbow"),
        some("arrows-20"),
        some("dagger", 2),
        some("thieves-tools"),
        some("potion-of-healing", 2),
      ],
      alignment: "Chaotic Neutral",
      details: {
        personality: "Never lies about anything small.",
        flaws: "Left the temple with more than they came with.",
      },
    },
  },
  {
    pitch: "Sees everything first, and shoots it.",
    character: {
      ...base,
      id: "ready-sylva",
      name: "Sylva Thornwick",
      raceId: "half-elf",
      classId: "ranger",
      subclassId: "hunter",
      backgroundId: "acolyte",
      baseScores: { str: 10, dex: 15, con: 13, int: 8, wis: 14, cha: 12 },
      chosenAbilityBonuses: { dex: 1, wis: 1 },
      chosenSkills: ["perception", "stealth", "survival", "nature", "animalHandling"],
      equipment: [
        on("scale-mail"),
        on("longbow"),
        some("arrows-20"),
        some("shortsword", 2),
        some("potion-of-healing", 2),
        some("hunting-trap"),
      ],
      alignment: "Neutral Good",
      details: {
        personality: "Talks to the dog before the owner.",
        bonds: "Knows every path in the wood but the one that leads home.",
      },
    },
  },
  {
    pitch: "Heals the party and burns the undead.",
    character: {
      ...base,
      id: "ready-bruna",
      name: "Bruna Stonehand",
      raceId: "hill-dwarf",
      classId: "cleric",
      subclassId: "life",
      backgroundId: "acolyte",
      baseScores: { str: 14, dex: 10, con: 13, int: 8, wis: 15, cha: 12 },
      chosenSkills: ["medicine", "persuasion"],
      equipment: [
        on("chain-mail"),
        on("shield"),
        on("mace"),
        some("holy-symbol"),
        some("potion-of-healing", 2),
        some("prayer-book"),
      ],
      alignment: "Lawful Good",
      details: {
        personality: "Will patch you up and tell you exactly whose fault it was.",
        ideals: "Nobody gets left on the floor.",
      },
    },
  },
  {
    pitch: "Throws fire, knows things, stays well back.",
    character: {
      ...base,
      id: "ready-ilyra",
      name: "Ilyra Vane",
      raceId: "high-elf",
      classId: "wizard",
      subclassId: "evocation",
      backgroundId: "lamplighter",
      baseScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
      chosenSkills: ["arcana", "investigation"],
      equipment: [
        on("quarterstaff"),
        some("spellbook"),
        some("arcane-focus"),
        some("potion-of-healing", 2),
        some("ink-and-quill"),
      ],
      alignment: "True Neutral",
      details: {
        personality: "Reads the inscription aloud before anyone can stop her.",
        flaws: "Has never once put a book back.",
      },
    },
  },
];

/** A ready hero of your own: the same person, with an id nobody else has. */
export function takeReadyHero(id: string, freshId: string, now = new Date()): Character | null {
  const found = READY_HEROES.find((r) => r.character.id === id);
  return found
    ? { ...structuredClone(found.character), id: freshId, createdAt: now.toISOString() }
    : null;
}
