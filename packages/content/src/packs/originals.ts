import type { ContentPackInput } from "../schema.js";

/**
 * Original backgrounds written for D&D Digital (the SRD only ships one).
 * Free to use and reskin. Mechanics follow the usual 5e background shape:
 * two skills, tools or languages, gear, gold and a narrative feature.
 */
export const originalsPack: ContentPackInput = {
  format: "dnd-digital-pack",
  formatVersion: 1,
  id: "dd-originals",
  name: "D&D Digital Originals",
  version: "1.0.0",
  license: "Project original",
  description: "Extra backgrounds written for this app.",
  backgrounds: [
    {
      id: "lamplighter",
      name: "Lamplighter",
      summary:
        "You walked the night streets with flame and ladder, and know what moves in the dark between lanterns.",
      skillProficiencies: ["perception", "stealth"],
      toolProficiencies: ["Tinker's tools"],
      equipment: [{ item: "torch", qty: 5 }, { item: "common-clothes" }, { item: "belt-pouch" }],
      gold: 10,
      feature: {
        name: "Keeper of the Night Streets",
        description:
          "Watchmen, beggars and night-workers in any town recognise your kind and will point you to safe routes, back doors and quiet rooms.",
      },
    },
    {
      id: "cartographer",
      name: "Wandering Cartographer",
      summary:
        "You have charted roads no one else bothered to walk, and sold the maps to those who'd follow.",
      skillProficiencies: ["survival", "history"],
      toolProficiencies: ["Cartographer's tools"],
      extraLanguages: 1,
      equipment: [
        { item: "map-case" },
        { item: "ink-and-quill" },
        { item: "travelers-clothes" },
        { item: "belt-pouch" },
      ],
      gold: 12,
      feature: {
        name: "The Lay of the Land",
        description:
          "After an hour studying an area you can sketch a reliable map of it, and you always know which way is north.",
      },
    },
    {
      id: "grave-warden",
      name: "Grave Warden",
      summary:
        "You tended the dead of a crowded city and learned to listen when the soil grew restless.",
      skillProficiencies: ["religion", "medicine"],
      extraLanguages: 1,
      equipment: [
        { item: "holy-symbol" },
        { item: "common-clothes" },
        { item: "belt-pouch" },
        { item: "torch", qty: 2 },
      ],
      gold: 10,
      feature: {
        name: "Ledger of the Departed",
        description:
          "Sextons and undertakers treat you as kin. You can learn who was buried where, when, and by whom.",
      },
    },
    {
      id: "disgraced-heir",
      name: "Disgraced Heir",
      summary:
        "Born to a name that once meant something, you lost it, and the people who took it still remember you.",
      skillProficiencies: ["persuasion", "deception"],
      toolProficiencies: ["One gaming set"],
      equipment: [{ item: "fine-clothes" }, { item: "signet-ring" }, { item: "belt-pouch" }],
      gold: 25,
      feature: {
        name: "Faded Crest",
        description:
          "Minor nobility may grant you an audience out of curiosity or pity, though your old rivals will hear you are back in town.",
      },
    },
    {
      id: "beastwarden",
      name: "Beastwarden",
      summary:
        "You raised hounds, hawks and stranger things for a lord's menagerie, and they still trust you more than people do.",
      skillProficiencies: ["animalHandling", "nature"],
      toolProficiencies: ["Herbalism kit"],
      equipment: [{ item: "hunting-trap" }, { item: "travelers-clothes" }, { item: "belt-pouch" }],
      gold: 10,
      feature: {
        name: "Gentle Hands",
        description:
          "Ordinary animals are calm around you, and stable masters, trappers and shepherds treat you as one of their own.",
      },
    },
  ],
};
