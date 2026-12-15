import type { ContentPackInput } from "../schema.js";

type ClassIn = NonNullable<ContentPackInput["classes"]>[number];

const ALL_SKILLS = "any" as const;

/**
 * SRD 5.1 classes, levels 1-3 features (more levels arrive with M2 levelling).
 * Mechanics follow the SRD; descriptions are short summaries written for this project.
 */
export const classes: ClassIn[] = [
  {
    id: "barbarian",
    name: "Barbarian",
    summary: "A storm of fury and muscle who shrugs off blows that would fell others.",
    hitDie: 12,
    primaryAbilities: ["str"],
    savingThrows: ["str", "con"],
    armorProficiencies: ["light", "medium", "shield"],
    weaponProficiencies: ["simple", "martial"],
    skillChoices: {
      count: 2,
      from: ["animalHandling", "athletics", "intimidation", "nature", "perception", "survival"],
    },
    unarmoredDefense: "con",
    unarmoredDefenseAllowsShield: true,
    subclassLevel: 3,
    subclassName: "Primal Path",
    subclasses: [
      {
        id: "berserker",
        name: "Path of the Berserker",
        summary: "Rage becomes a frenzy of extra attacks.",
      },
    ],
    features: [
      {
        level: 1,
        name: "Rage",
        description:
          "Bonus action: for a minute, advantage on STR checks and saves, +2 melee damage, and resistance to bludgeoning, piercing and slashing. 2 uses per long rest.",
      },
      {
        level: 1,
        name: "Unarmored Defense",
        description: "Without armour your AC is 10 + DEX + CON (a shield still helps).",
      },
      {
        level: 2,
        name: "Reckless Attack",
        description:
          "Gain advantage on your STR melee attacks this turn; attacks against you have advantage until your next turn.",
      },
      {
        level: 2,
        name: "Danger Sense",
        description: "Advantage on DEX saves against effects you can see.",
      },
      { level: 3, name: "Primal Path", description: "Choose the path your rage follows." },
    ],
    equipmentKits: [
      {
        id: "greataxe-kit",
        label: "Greataxe, two handaxes, explorer's pack, four javelins",
        items: [
          { item: "greataxe" },
          { item: "handaxe", qty: 2 },
          { item: "explorers-pack" },
          { item: "javelin", qty: 4 },
        ],
      },
      {
        id: "warrior-kit",
        label: "Battleaxe, two handaxes, explorer's pack, four javelins",
        items: [
          { item: "battleaxe" },
          { item: "handaxe", qty: 2 },
          { item: "explorers-pack" },
          { item: "javelin", qty: 4 },
        ],
      },
    ],
  },
  {
    id: "bard",
    name: "Bard",
    summary: "A weaver of song and story whose words carry real magic.",
    hitDie: 8,
    primaryAbilities: ["cha"],
    savingThrows: ["dex", "cha"],
    armorProficiencies: ["light"],
    weaponProficiencies: ["simple", "hand-crossbow", "longsword", "rapier", "shortsword"],
    toolProficiencies: ["Three musical instruments"],
    skillChoices: { count: 3, from: ALL_SKILLS },
    spellcasting: { ability: "cha", progression: "full" },
    subclassLevel: 3,
    subclassName: "Bard College",
    subclasses: [
      { id: "lore", name: "College of Lore", summary: "Collector of secrets and cutting words." },
    ],
    features: [
      {
        level: 1,
        name: "Spellcasting",
        description: "You cast bard spells using Charisma, with an instrument as your focus.",
      },
      {
        level: 1,
        name: "Bardic Inspiration",
        description:
          "Bonus action: give an ally a d6 to add to one roll in the next 10 minutes. Uses equal your CHA modifier per long rest.",
      },
      {
        level: 2,
        name: "Jack of All Trades",
        description: "Add half your proficiency bonus to checks you aren't proficient in.",
      },
      {
        level: 2,
        name: "Song of Rest",
        description: "Allies who spend hit dice during your short rest regain an extra 1d6 HP.",
      },
      { level: 3, name: "Bard College", description: "Choose your college." },
      {
        level: 3,
        name: "Expertise",
        description: "Double your proficiency bonus for two skills you're proficient in.",
      },
    ],
    equipmentKits: [
      {
        id: "rapier-kit",
        label: "Rapier, diplomat's pack, lute, leather armour, dagger",
        items: [
          { item: "rapier" },
          { item: "diplomats-pack" },
          { item: "lute" },
          { item: "leather" },
          { item: "dagger" },
        ],
      },
      {
        id: "sword-kit",
        label: "Longsword, entertainer's pack, lute, leather armour, dagger",
        items: [
          { item: "longsword" },
          { item: "entertainers-pack" },
          { item: "lute" },
          { item: "leather" },
          { item: "dagger" },
        ],
      },
    ],
  },
  {
    id: "cleric",
    name: "Cleric",
    summary: "A chosen vessel of divine power, healer and hammer both.",
    hitDie: 8,
    primaryAbilities: ["wis"],
    savingThrows: ["wis", "cha"],
    armorProficiencies: ["light", "medium", "shield"],
    weaponProficiencies: ["simple"],
    skillChoices: { count: 2, from: ["history", "insight", "medicine", "persuasion", "religion"] },
    spellcasting: { ability: "wis", progression: "full" },
    subclassLevel: 1,
    subclassName: "Divine Domain",
    subclasses: [
      { id: "life", name: "Life Domain", summary: "Masterful healing and heavy armour." },
    ],
    features: [
      {
        level: 1,
        name: "Spellcasting",
        description:
          "You prepare cleric spells each day and cast them with Wisdom, using a holy symbol.",
      },
      { level: 1, name: "Divine Domain", description: "Choose the domain of your god." },
      {
        level: 2,
        name: "Channel Divinity",
        description: "Once per short rest, channel divine energy, such as Turn Undead.",
      },
    ],
    equipmentKits: [
      {
        id: "mace-kit",
        label: "Mace, scale mail, light crossbow and bolts, priest's pack, shield, holy symbol",
        items: [
          { item: "mace" },
          { item: "scale-mail" },
          { item: "light-crossbow" },
          { item: "bolts-20" },
          { item: "priests-pack" },
          { item: "shield" },
          { item: "holy-symbol" },
        ],
      },
      {
        id: "hammer-kit",
        label:
          "Mace, leather armour, light crossbow and bolts, explorer's pack, shield, holy symbol",
        items: [
          { item: "mace" },
          { item: "leather" },
          { item: "light-crossbow" },
          { item: "bolts-20" },
          { item: "explorers-pack" },
          { item: "shield" },
          { item: "holy-symbol" },
        ],
      },
    ],
  },
  {
    id: "druid",
    name: "Druid",
    summary: "Keeper of the old ways who speaks with beasts and wears their shapes.",
    hitDie: 8,
    primaryAbilities: ["wis"],
    savingThrows: ["int", "wis"],
    armorProficiencies: ["light", "medium", "shield"],
    weaponProficiencies: [
      "club",
      "dagger",
      "dart",
      "javelin",
      "mace",
      "quarterstaff",
      "scimitar",
      "sickle",
      "sling",
      "spear",
    ],
    toolProficiencies: ["Herbalism kit"],
    skillChoices: {
      count: 2,
      from: [
        "arcana",
        "animalHandling",
        "insight",
        "medicine",
        "nature",
        "perception",
        "religion",
        "survival",
      ],
    },
    spellcasting: { ability: "wis", progression: "full" },
    subclassLevel: 2,
    subclassName: "Druid Circle",
    subclasses: [
      {
        id: "land",
        name: "Circle of the Land",
        summary: "Draws spells from the land that shaped you.",
      },
    ],
    features: [
      { level: 1, name: "Druidic", description: "You know the secret language of druids." },
      {
        level: 1,
        name: "Spellcasting",
        description: "You prepare druid spells and cast them with Wisdom, using a druidic focus.",
      },
      {
        level: 2,
        name: "Wild Shape",
        description: "Twice per short rest, take the form of a beast you have seen.",
      },
      { level: 2, name: "Druid Circle", description: "Choose your circle." },
    ],
    equipmentKits: [
      {
        id: "scimitar-kit",
        label: "Scimitar, leather armour, explorer's pack, druidic focus",
        items: [
          { item: "scimitar" },
          { item: "leather" },
          { item: "explorers-pack" },
          { item: "druidic-focus" },
        ],
      },
      {
        id: "shield-kit",
        label: "Wooden shield, quarterstaff, leather armour, explorer's pack, druidic focus",
        items: [
          { item: "shield" },
          { item: "quarterstaff" },
          { item: "leather" },
          { item: "explorers-pack" },
          { item: "druidic-focus" },
        ],
      },
    ],
  },
  {
    id: "fighter",
    name: "Fighter",
    summary: "A master of arms and armour, disciplined and relentless.",
    hitDie: 10,
    primaryAbilities: ["str", "dex"],
    savingThrows: ["str", "con"],
    armorProficiencies: ["light", "medium", "heavy", "shield"],
    weaponProficiencies: ["simple", "martial"],
    skillChoices: {
      count: 2,
      from: [
        "acrobatics",
        "animalHandling",
        "athletics",
        "history",
        "insight",
        "intimidation",
        "perception",
        "survival",
      ],
    },
    subclassLevel: 3,
    subclassName: "Martial Archetype",
    subclasses: [
      {
        id: "champion",
        name: "Champion",
        summary: "Raw athletic excellence and wider critical hits.",
      },
    ],
    features: [
      {
        level: 1,
        name: "Fighting Style",
        description:
          "Adopt a style such as Defense (+1 AC in armour) or Dueling (+2 damage one-handed).",
      },
      {
        level: 1,
        name: "Second Wind",
        description: "Bonus action, once per short rest: regain 1d10 + fighter level HP.",
      },
      {
        level: 2,
        name: "Action Surge",
        description: "Once per short rest, take one extra action on your turn.",
      },
      { level: 3, name: "Martial Archetype", description: "Choose your archetype." },
    ],
    equipmentKits: [
      {
        id: "knight-kit",
        label: "Chain mail, longsword, shield, light crossbow and bolts, dungeoneer's pack",
        items: [
          { item: "chain-mail" },
          { item: "longsword" },
          { item: "shield" },
          { item: "light-crossbow" },
          { item: "bolts-20" },
          { item: "dungeoneers-pack" },
        ],
      },
      {
        id: "archer-kit",
        label: "Leather armour, longbow and arrows, two shortswords, explorer's pack",
        items: [
          { item: "leather" },
          { item: "longbow" },
          { item: "arrows-20" },
          { item: "shortsword", qty: 2 },
          { item: "explorers-pack" },
        ],
      },
      {
        id: "greatsword-kit",
        label: "Chain mail, greatsword, two handaxes, explorer's pack",
        items: [
          { item: "chain-mail" },
          { item: "greatsword" },
          { item: "handaxe", qty: 2 },
          { item: "explorers-pack" },
        ],
      },
    ],
  },
  {
    id: "monk",
    name: "Monk",
    summary: "A disciplined ascetic whose body is the weapon and ki the fuel.",
    hitDie: 8,
    primaryAbilities: ["dex", "wis"],
    savingThrows: ["str", "dex"],
    armorProficiencies: [],
    weaponProficiencies: ["simple", "shortsword"],
    skillChoices: {
      count: 2,
      from: ["acrobatics", "athletics", "history", "insight", "religion", "stealth"],
    },
    unarmoredDefense: "wis",
    unarmoredDefenseAllowsShield: false,
    subclassLevel: 3,
    subclassName: "Monastic Tradition",
    subclasses: [
      {
        id: "open-hand",
        name: "Way of the Open Hand",
        summary: "Strikes that topple, push and heal.",
      },
    ],
    features: [
      {
        level: 1,
        name: "Unarmored Defense",
        description: "Without armour or shield your AC is 10 + DEX + WIS.",
      },
      {
        level: 1,
        name: "Martial Arts",
        description:
          "Use DEX for unarmed strikes and monk weapons, roll a d4 for their damage, and make an unarmed strike as a bonus action.",
      },
      {
        level: 2,
        name: "Ki",
        description:
          "Spend ki points (equal to your level) on Flurry of Blows, Patient Defense or Step of the Wind.",
      },
      {
        level: 2,
        name: "Unarmored Movement",
        description: "+10 ft speed without armour or shield.",
      },
      {
        level: 3,
        name: "Deflect Missiles",
        description:
          "Use your reaction to reduce ranged weapon damage, and catch and throw back the missile.",
      },
    ],
    equipmentKits: [
      {
        id: "shortsword-kit",
        label: "Shortsword, dungeoneer's pack, ten darts",
        items: [{ item: "shortsword" }, { item: "dungeoneers-pack" }, { item: "dart", qty: 10 }],
      },
      {
        id: "staff-kit",
        label: "Quarterstaff, explorer's pack, ten darts",
        items: [{ item: "quarterstaff" }, { item: "explorers-pack" }, { item: "dart", qty: 10 }],
      },
    ],
  },
  {
    id: "paladin",
    name: "Paladin",
    summary: "A holy warrior bound by an oath, smiting evil with radiant steel.",
    hitDie: 10,
    primaryAbilities: ["str", "cha"],
    savingThrows: ["wis", "cha"],
    armorProficiencies: ["light", "medium", "heavy", "shield"],
    weaponProficiencies: ["simple", "martial"],
    skillChoices: {
      count: 2,
      from: ["athletics", "insight", "intimidation", "medicine", "persuasion", "religion"],
    },
    spellcasting: { ability: "cha", progression: "half" },
    subclassLevel: 3,
    subclassName: "Sacred Oath",
    subclasses: [
      {
        id: "devotion",
        name: "Oath of Devotion",
        summary: "The shining knight of honesty and courage.",
      },
    ],
    features: [
      {
        level: 1,
        name: "Divine Sense",
        description:
          "Sense celestials, fiends and undead within 60 ft. Uses: 1 + CHA modifier per long rest.",
      },
      {
        level: 1,
        name: "Lay on Hands",
        description: "A pool of healing equal to 5 x paladin level, restored on a long rest.",
      },
      { level: 2, name: "Fighting Style", description: "Adopt a combat style." },
      {
        level: 2,
        name: "Spellcasting",
        description: "You prepare paladin spells and cast them with Charisma.",
      },
      {
        level: 2,
        name: "Divine Smite",
        description:
          "When you hit with a melee weapon, spend a spell slot for +2d8 radiant damage (more against undead and fiends).",
      },
      { level: 3, name: "Divine Health", description: "You are immune to disease." },
      { level: 3, name: "Sacred Oath", description: "Swear your oath." },
    ],
    equipmentKits: [
      {
        id: "crusader-kit",
        label: "Longsword, shield, five javelins, priest's pack, chain mail, holy symbol",
        items: [
          { item: "longsword" },
          { item: "shield" },
          { item: "javelin", qty: 5 },
          { item: "priests-pack" },
          { item: "chain-mail" },
          { item: "holy-symbol" },
        ],
      },
      {
        id: "zealot-kit",
        label: "Greatsword, five javelins, explorer's pack, chain mail, holy symbol",
        items: [
          { item: "greatsword" },
          { item: "javelin", qty: 5 },
          { item: "explorers-pack" },
          { item: "chain-mail" },
          { item: "holy-symbol" },
        ],
      },
    ],
  },
  {
    id: "ranger",
    name: "Ranger",
    summary: "A hunter of the wild borders, tracker of beasts and worse.",
    hitDie: 10,
    primaryAbilities: ["dex", "wis"],
    savingThrows: ["str", "dex"],
    armorProficiencies: ["light", "medium", "shield"],
    weaponProficiencies: ["simple", "martial"],
    skillChoices: {
      count: 3,
      from: [
        "animalHandling",
        "athletics",
        "insight",
        "investigation",
        "nature",
        "perception",
        "stealth",
        "survival",
      ],
    },
    spellcasting: { ability: "wis", progression: "half" },
    subclassLevel: 3,
    subclassName: "Ranger Archetype",
    subclasses: [
      { id: "hunter", name: "Hunter", summary: "Specialist in bringing down dangerous prey." },
    ],
    features: [
      {
        level: 1,
        name: "Favored Enemy",
        description:
          "Choose a type of creature; advantage on tracking it and recalling lore about it.",
      },
      {
        level: 1,
        name: "Natural Explorer",
        description: "Choose a favoured terrain where travel is easier and you can't get lost.",
      },
      {
        level: 2,
        name: "Fighting Style",
        description: "Adopt a combat style, such as Archery (+2 to ranged attacks).",
      },
      {
        level: 2,
        name: "Spellcasting",
        description: "You know ranger spells and cast them with Wisdom.",
      },
      {
        level: 3,
        name: "Primeval Awareness",
        description: "Spend a spell slot to sense certain creature types nearby.",
      },
      { level: 3, name: "Ranger Archetype", description: "Choose your archetype." },
    ],
    equipmentKits: [
      {
        id: "scout-kit",
        label: "Scale mail, two shortswords, explorer's pack, longbow and arrows",
        items: [
          { item: "scale-mail" },
          { item: "shortsword", qty: 2 },
          { item: "explorers-pack" },
          { item: "longbow" },
          { item: "arrows-20" },
        ],
      },
      {
        id: "stalker-kit",
        label: "Leather armour, two shortswords, dungeoneer's pack, longbow and arrows",
        items: [
          { item: "leather" },
          { item: "shortsword", qty: 2 },
          { item: "dungeoneers-pack" },
          { item: "longbow" },
          { item: "arrows-20" },
        ],
      },
    ],
  },
  {
    id: "rogue",
    name: "Rogue",
    summary: "A shadow with a knife and a plan, striking where it hurts most.",
    hitDie: 8,
    primaryAbilities: ["dex"],
    savingThrows: ["dex", "int"],
    armorProficiencies: ["light"],
    weaponProficiencies: ["simple", "hand-crossbow", "longsword", "rapier", "shortsword"],
    toolProficiencies: ["Thieves' tools"],
    skillChoices: {
      count: 4,
      from: [
        "acrobatics",
        "athletics",
        "deception",
        "insight",
        "intimidation",
        "investigation",
        "perception",
        "performance",
        "persuasion",
        "sleightOfHand",
        "stealth",
      ],
    },
    subclassLevel: 3,
    subclassName: "Roguish Archetype",
    subclasses: [
      { id: "thief", name: "Thief", summary: "Fast hands, climbing and using items in a blink." },
    ],
    features: [
      {
        level: 1,
        name: "Expertise",
        description:
          "Double your proficiency bonus for two skills (or one skill and thieves' tools).",
      },
      {
        level: 1,
        name: "Sneak Attack",
        description:
          "Once per turn, +1d6 damage when you have advantage or an ally is next to your target (finesse or ranged weapon).",
      },
      {
        level: 1,
        name: "Thieves' Cant",
        description: "A secret mix of jargon and signs known to thieves.",
      },
      {
        level: 2,
        name: "Cunning Action",
        description: "Dash, Disengage or Hide as a bonus action.",
      },
      { level: 3, name: "Roguish Archetype", description: "Choose your archetype." },
    ],
    equipmentKits: [
      {
        id: "burglar-kit",
        label:
          "Rapier, shortbow and arrows, burglar's pack, leather armour, two daggers, thieves' tools",
        items: [
          { item: "rapier" },
          { item: "shortbow" },
          { item: "arrows-20" },
          { item: "burglars-pack" },
          { item: "leather" },
          { item: "dagger", qty: 2 },
          { item: "thieves-tools" },
        ],
      },
      {
        id: "cutpurse-kit",
        label:
          "Shortsword, shortbow and arrows, dungeoneer's pack, leather armour, two daggers, thieves' tools",
        items: [
          { item: "shortsword" },
          { item: "shortbow" },
          { item: "arrows-20" },
          { item: "dungeoneers-pack" },
          { item: "leather" },
          { item: "dagger", qty: 2 },
          { item: "thieves-tools" },
        ],
      },
    ],
  },
  {
    id: "sorcerer",
    name: "Sorcerer",
    summary: "Magic runs in the blood, raw and bent to will.",
    hitDie: 6,
    primaryAbilities: ["cha"],
    savingThrows: ["con", "cha"],
    armorProficiencies: [],
    weaponProficiencies: ["dagger", "dart", "sling", "quarterstaff", "light-crossbow"],
    skillChoices: {
      count: 2,
      from: ["arcana", "deception", "insight", "intimidation", "persuasion", "religion"],
    },
    spellcasting: { ability: "cha", progression: "full" },
    subclassLevel: 1,
    subclassName: "Sorcerous Origin",
    subclasses: [
      {
        id: "draconic",
        name: "Draconic Bloodline",
        summary: "Dragon blood hardens your skin and fuels your spells.",
      },
    ],
    features: [
      {
        level: 1,
        name: "Spellcasting",
        description: "You know sorcerer spells and cast them with Charisma.",
      },
      { level: 1, name: "Sorcerous Origin", description: "Choose the source of your power." },
      {
        level: 2,
        name: "Font of Magic",
        description: "Sorcery points (equal to level) convert to and from spell slots.",
      },
      {
        level: 3,
        name: "Metamagic",
        description: "Twist your spells: twin them, quicken them, extend them and more.",
      },
    ],
    equipmentKits: [
      {
        id: "crossbow-kit",
        label: "Light crossbow and bolts, component pouch, dungeoneer's pack, two daggers",
        items: [
          { item: "light-crossbow" },
          { item: "bolts-20" },
          { item: "component-pouch" },
          { item: "dungeoneers-pack" },
          { item: "dagger", qty: 2 },
        ],
      },
      {
        id: "focus-kit",
        label: "Quarterstaff, arcane focus, explorer's pack, two daggers",
        items: [
          { item: "quarterstaff" },
          { item: "arcane-focus" },
          { item: "explorers-pack" },
          { item: "dagger", qty: 2 },
        ],
      },
    ],
  },
  {
    id: "warlock",
    name: "Warlock",
    summary: "Power bargained from something vast, and a debt that lingers.",
    hitDie: 8,
    primaryAbilities: ["cha"],
    savingThrows: ["wis", "cha"],
    armorProficiencies: ["light"],
    weaponProficiencies: ["simple"],
    skillChoices: {
      count: 2,
      from: [
        "arcana",
        "deception",
        "history",
        "intimidation",
        "investigation",
        "nature",
        "religion",
      ],
    },
    spellcasting: { ability: "cha", progression: "pact" },
    subclassLevel: 1,
    subclassName: "Otherworldly Patron",
    subclasses: [
      { id: "fiend", name: "The Fiend", summary: "A pact with a lord of the lower planes." },
    ],
    features: [
      {
        level: 1,
        name: "Otherworldly Patron",
        description: "Choose the entity you bargained with.",
      },
      {
        level: 1,
        name: "Pact Magic",
        description:
          "Few spell slots, always cast at your highest level, and they return on a short rest.",
      },
      {
        level: 2,
        name: "Eldritch Invocations",
        description: "Learn two invocations, fragments of forbidden knowledge.",
      },
      {
        level: 3,
        name: "Pact Boon",
        description: "Your patron grants a blade, a chain familiar or a tome.",
      },
    ],
    equipmentKits: [
      {
        id: "occult-kit",
        label:
          "Light crossbow and bolts, component pouch, scholar's pack, leather armour, two daggers",
        items: [
          { item: "light-crossbow" },
          { item: "bolts-20" },
          { item: "component-pouch" },
          { item: "scholars-pack" },
          { item: "leather" },
          { item: "dagger", qty: 2 },
        ],
      },
      {
        id: "dungeon-kit",
        label: "Quarterstaff, arcane focus, dungeoneer's pack, leather armour, two daggers",
        items: [
          { item: "quarterstaff" },
          { item: "arcane-focus" },
          { item: "dungeoneers-pack" },
          { item: "leather" },
          { item: "dagger", qty: 2 },
        ],
      },
    ],
  },
  {
    id: "wizard",
    name: "Wizard",
    summary: "A scholar of the arcane whose spellbook is their greatest weapon.",
    hitDie: 6,
    primaryAbilities: ["int"],
    savingThrows: ["int", "wis"],
    armorProficiencies: [],
    weaponProficiencies: ["dagger", "dart", "sling", "quarterstaff", "light-crossbow"],
    skillChoices: {
      count: 2,
      from: ["arcana", "history", "insight", "investigation", "medicine", "religion"],
    },
    spellcasting: { ability: "int", progression: "full" },
    subclassLevel: 2,
    subclassName: "Arcane Tradition",
    subclasses: [
      {
        id: "evocation",
        name: "School of Evocation",
        summary: "Sculpt explosive spells around your allies.",
      },
    ],
    features: [
      {
        level: 1,
        name: "Spellcasting",
        description: "You prepare spells from your spellbook and cast them with Intelligence.",
      },
      {
        level: 1,
        name: "Arcane Recovery",
        description:
          "Once a day on a short rest, recover spell slots totalling half your wizard level.",
      },
      { level: 2, name: "Arcane Tradition", description: "Choose your school." },
    ],
    equipmentKits: [
      {
        id: "staff-kit",
        label: "Quarterstaff, component pouch, scholar's pack, spellbook",
        items: [
          { item: "quarterstaff" },
          { item: "component-pouch" },
          { item: "scholars-pack" },
          { item: "spellbook" },
        ],
      },
      {
        id: "dagger-kit",
        label: "Dagger, arcane focus, explorer's pack, spellbook",
        items: [
          { item: "dagger" },
          { item: "arcane-focus" },
          { item: "explorers-pack" },
          { item: "spellbook" },
        ],
      },
    ],
  },
];
