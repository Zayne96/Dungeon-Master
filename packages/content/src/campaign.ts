/**
 * Adventure books: a campaign the Dungeon Master follows, chapter by
 * chapter. Written for this project, imported by a player from a book they
 * own (kept on their machine), or taken from an openly licensed adventure.
 * The DM reads the current chapter in full and adapts it to what the
 * players actually do.
 */
import { z } from "zod";

const mapKind = z.enum(["dungeon", "cave", "town", "wilderness", "none"]);
const ambience = z.enum(["tavern", "dungeon", "forest", "storm", "town", "battle", "silence"]);

export const bookSceneSchema = z.object({
  title: z.string().min(1).max(200),
  /** What the place is like and what happens here. */
  description: z.string().max(6000),
  map: mapKind.optional(),
  ambience: ambience.optional(),
  /** Names of NPCs met here (see the book's NPC list). */
  npcs: z.array(z.string().max(120)).max(30).default([]),
  /** Foes, by SRD monster id where one fits (e.g. goblin, skeleton). */
  encounters: z
    .array(
      z.object({
        monsterId: z.string().max(80),
        count: z.number().int().min(1).max(30).default(1),
        note: z.string().max(400).optional(),
      }),
    )
    .max(20)
    .default([]),
  /** Things the players can discover. */
  secrets: z.array(z.string().max(600)).max(30).default([]),
  treasure: z.array(z.string().max(300)).max(30).default([]),
});

export const bookChapterSchema = z.object({
  title: z.string().min(1).max(200),
  summary: z.string().max(4000),
  /** What the party is trying to achieve; reaching it moves the story on. */
  goal: z.string().max(1000).optional(),
  scenes: z.array(bookSceneSchema).max(60).default([]),
  /** The chapter's text from the source, for the DM to draw on (imported books). */
  text: z.string().max(120_000).optional(),
});

export const bookNpcSchema = z.object({
  name: z.string().min(1).max(120),
  role: z.string().max(200).default(""),
  description: z.string().max(1500).default(""),
  wants: z.string().max(600).optional(),
});

export const campaignBookSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9.-]*$/, "campaign ids are lowercase, e.g. the-sunken-bell"),
  title: z.string().min(1).max(200),
  /** The pitch, shown in the lobby and given to the DM. */
  summary: z.string().max(4000),
  levels: z.string().max(40).optional(),
  tone: z.string().max(200).optional(),
  /** Credit line and licence for adventures written by others. */
  credit: z.string().max(1000).optional(),
  license: z.string().max(200).optional(),
  /** Imported from a book the player owns: never shared or committed. */
  personal: z.boolean().default(false),
  hooks: z.array(z.string().max(600)).max(12).default([]),
  npcs: z.array(bookNpcSchema).max(120).default([]),
  chapters: z.array(bookChapterSchema).min(1).max(40),
});

export type CampaignBook = z.infer<typeof campaignBookSchema>;
export type CampaignBookInput = z.input<typeof campaignBookSchema>;
export type BookChapter = z.infer<typeof bookChapterSchema>;
