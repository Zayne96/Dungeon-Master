/**
 * The contract between the AI Dungeon Master and the game. The model never
 * changes state directly: it returns narration plus a list of typed actions,
 * which `applyDmTurn` validates against the rules and turns into events.
 */
import { z } from "zod";

export const ABILITY = z.enum(["str", "dex", "con", "int", "wis", "cha"]);
export const MOOD = z.enum(["calm", "tense", "eerie", "triumphant", "sombre", "playful", "combat"]);
export const MAP_KIND = z.enum(["dungeon", "cave", "town", "wilderness", "none"]);

const requestCheck = z.object({
  type: z.literal("request_check"),
  characterId: z.string(),
  kind: z.enum(["check", "save", "attack", "death"]),
  ability: ABILITY,
  /** A skill id like "perception", or "" for a plain ability check. */
  skill: z.string(),
  /** DC for checks and saves; the target's AC for attacks. */
  dc: z.number().int().min(1).max(40),
  label: z.string(),
  mode: z.enum(["normal", "advantage", "disadvantage"]),
  /** What a failure would cost, in a few words the players see before they roll. */
  stakes: z.string().optional(),
});

const requestRoll = z.object({
  type: z.literal("request_roll"),
  characterId: z.string(),
  /** Dice notation such as "1d8+3". */
  dice: z.string(),
  label: z.string(),
});

const spawnMonsters = z.object({
  type: z.literal("spawn_monsters"),
  monsterId: z.string(),
  count: z.number().int().min(1).max(12),
  /** 0.2 to 1: weaker than the stat block, so a small or low-level party stands a chance. */
  might: z.number().min(0.2).max(1).optional(),
});

const monsterAttack = z.object({
  type: z.literal("monster_attack"),
  /** The spawned instance id, e.g. "goblin-1". */
  instanceId: z.string(),
  /** Name of one of the monster's actions, e.g. "Scimitar". */
  action: z.string(),
  targetId: z.string(),
});

const damage = z.object({
  type: z.literal("apply_damage"),
  targetId: z.string(),
  amount: z.number().int().min(0).max(500),
  damageType: z.string(),
  source: z.string(),
});

const healAction = z.object({
  type: z.literal("heal"),
  targetId: z.string(),
  amount: z.number().int().min(1).max(500),
  source: z.string(),
});

const condition = z.object({
  type: z.literal("condition"),
  targetId: z.string(),
  condition: z.string(),
  op: z.enum(["add", "remove"]),
});

const simple = z.object({ type: z.enum(["start_combat", "end_combat", "next_turn"]) });

const removeMonster = z.object({ type: z.literal("remove_monster"), instanceId: z.string() });

const awardXp = z.object({
  type: z.literal("award_xp"),
  amount: z.number().int().min(0).max(100000),
  reason: z.string(),
});

const giveItem = z.object({
  type: z.literal("give_item"),
  characterId: z.string(),
  item: z.string(),
  qty: z.number().int().min(1).max(999),
});

const gold = z.object({
  type: z.literal("gold"),
  characterId: z.string(),
  amount: z.number().int().min(-100000).max(100000),
});

const quest = z.object({
  type: z.literal("quest"),
  questId: z.string(),
  title: z.string(),
  status: z.enum(["active", "completed", "failed"]),
  note: z.string(),
});

/** How a place is laid out, for the board (see @dnd/mapgen MapPlan). Every field may be left out. */
export const MAP_LAYOUT = z.object({
  size: z.enum(["small", "medium", "large"]).optional(),
  water: z.enum(["none", "some", "lots"]).optional(),
  density: z.enum(["sparse", "normal", "dense"]).optional(),
  light: z.enum(["dark", "dim", "bright"]).optional(),
  features: z
    .array(
      z.enum([
        "altar",
        "chest",
        "pillar",
        "statue",
        "well",
        "campfire",
        "barrel",
        "table",
        "bookshelf",
        "bed",
        "crates",
        "throne",
      ]),
    )
    .optional(),
});

const scene = z.object({
  type: z.literal("set_scene"),
  title: z.string(),
  description: z.string(),
  map: MAP_KIND,
  layout: MAP_LAYOUT.optional(),
  ambience: z.enum(["tavern", "dungeon", "forest", "storm", "town", "battle", "silence"]),
  /**
   * Who and what is here and the ways on, shown to the players as things to
   * tap. Left out for a scene from the adventure book, which brings its own.
   */
  points: z
    .array(
      z.object({ kind: z.enum(["person", "thing", "way"]), label: z.string(), sub: z.string() }),
    )
    .optional(),
});

const journal = z.object({ type: z.literal("journal"), text: z.string() });

/** Move the story on to another chapter of the adventure book (0-based). */
const chapter = z.object({ type: z.literal("chapter"), chapter: z.number().int() });

/** The party rests: a short rest patches wounds, a long one restores everything. */
const rest = z.object({ type: z.literal("rest"), kind: z.enum(["short", "long"]) });

/** One of the scene's points has been dealt with. */
const visited = z.object({ type: z.literal("visited"), pointId: z.string() });

/** The hero's next attack in this fight has advantage. */
const grantAdvantage = z.object({ type: z.literal("grant_advantage"), characterId: z.string() });

/** An improvised deed uses up the hero's action or bonus action this turn. */
const spend = z.object({
  type: z.literal("spend"),
  characterId: z.string(),
  cost: z.enum(["action", "bonus"]),
  reason: z.string(),
});

/** Something only this hero notices, remembers or suspects. Only their phone shows it. */
const whisper = z.object({
  type: z.literal("whisper"),
  characterId: z.string(),
  text: z.string(),
  /** The fact behind the whisper, if telling the others would reveal one. */
  secret: z.string().optional(),
});

/** Trouble the party stirs up (positive) or shakes off (negative). */
const danger = z.object({
  type: z.literal("danger"),
  by: z.number().int().min(-3).max(3),
  reason: z.string(),
});

export const dmActionSchema = z.discriminatedUnion("type", [
  requestCheck,
  requestRoll,
  spawnMonsters,
  monsterAttack,
  damage,
  healAction,
  condition,
  simple,
  removeMonster,
  awardXp,
  giveItem,
  gold,
  quest,
  scene,
  journal,
  chapter,
  rest,
  visited,
  grantAdvantage,
  spend,
  whisper,
  danger,
]);

export const dmTurnSchema = z.object({
  /** What the DM says aloud. Second person, present tense, a few sentences. */
  narration: z.string(),
  /** "Narrator", or the name of the NPC speaking. */
  speaker: z.string(),
  mood: MOOD,
  actions: z.array(dmActionSchema),
  /** Up to three short things the players might do next, shown as tappable hints. */
  suggestions: z.array(z.string()),
});

export type DmAction = z.infer<typeof dmActionSchema>;
export type DmTurn = z.infer<typeof dmTurnSchema>;
