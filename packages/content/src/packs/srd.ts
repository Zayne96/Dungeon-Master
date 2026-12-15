import type { ContentPackInput } from "../schema.js";
import { races } from "./srd-races.js";
import { classes } from "./srd-classes.js";
import { weapons, armor, gear } from "./srd-items.js";

export const SRD_ATTRIBUTION =
  'This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC, ' +
  "available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the " +
  "Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.";

export const srdPack: ContentPackInput = {
  format: "dnd-digital-pack",
  formatVersion: 1,
  id: "srd-5.1",
  name: "System Reference Document 5.1",
  version: "1.0.0",
  license: "CC-BY-4.0",
  attribution: SRD_ATTRIBUTION,
  description: "Core races, classes, backgrounds and equipment from the 5e SRD.",
  races,
  classes,
  items: [...weapons, ...armor, ...gear],
  backgrounds: [
    {
      id: "acolyte",
      name: "Acolyte",
      summary: "Raised in service to a temple, you know its rites and its people.",
      skillProficiencies: ["insight", "religion"],
      extraLanguages: 2,
      equipment: [
        { item: "holy-symbol" },
        { item: "prayer-book" },
        { item: "incense-5" },
        { item: "vestments" },
        { item: "common-clothes" },
        { item: "belt-pouch" },
      ],
      gold: 15,
      feature: {
        name: "Shelter of the Faithful",
        description:
          "Temples of your faith give you and your companions free healing and care, and the priests will support you within reason.",
      },
    },
  ],
};
