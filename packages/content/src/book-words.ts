/**
 * Reading an adventure's paragraphs: which are meant to be read aloud to the
 * players, and which foes a passage sets against them.
 */
import type { CampaignBook } from "./campaign.js";

type Scene = CampaignBook["chapters"][number]["scenes"][number];

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  "a pair of": 2,
  "a couple of": 2,
  "a dozen": 12,
  "half a dozen": 6,
  "a half-dozen": 6,
  several: 3,
  some: 2,
};

/**
 * Creatures a book may name, and the monster the table plays them with when
 * its own bestiary lacks them. Names are from the SRD 5.1.
 */
const CREATURES: Record<string, string> = {
  goblin: "goblin",
  kobold: "kobold",
  bandit: "bandit",
  "bandit captain": "bandit-captain",
  skeleton: "skeleton",
  zombie: "zombie",
  wolf: "wolf",
  "dire wolf": "dire-wolf",
  "winter wolf": "winter-wolf",
  "giant rat": "giant-rat",
  rat: "giant-rat",
  "giant spider": "giant-spider",
  orc: "orc",
  hobgoblin: "hobgoblin",
  bugbear: "bugbear",
  gnoll: "gnoll",
  ghoul: "ghoul",
  ogre: "ogre",
  owlbear: "owlbear",
  cultist: "cultist",
  guard: "guard",
  "gelatinous cube": "gelatinous-cube",
  mimic: "mimic",
  "red dragon wyrmling": "red-dragon-wyrmling",
  // Stand-ins: the nearest monster the table knows.
  thug: "bandit",
  "cult fanatic": "cultist",
  veteran: "bandit-captain",
  knight: "bandit-captain",
  gladiator: "bandit-captain",
  berserker: "orc",
  scout: "bandit",
  spy: "bandit",
  assassin: "bandit-captain",
  "tribal warrior": "bandit",
  acolyte: "cultist",
  priest: "cultist",
  mage: "cultist",
  apprentice: "cultist",
  troll: "ogre",
  ettin: "ogre",
  "hill giant": "ogre",
  minotaur: "ogre",
  "flesh golem": "ogre",
  stirge: "giant-rat",
  "swarm of rats": "giant-rat",
  "giant centipede": "giant-rat",
  kenku: "goblin",
  imp: "kobold",
  quasit: "kobold",
  wererat: "bugbear",
  werewolf: "dire-wolf",
  "dire rat": "giant-rat",
  ghast: "ghoul",
  wight: "ghoul",
  specter: "ghoul",
  ghost: "ghoul",
  shadow: "ghoul",
  nothic: "ghoul",
  gargoyle: "ogre",
  "intellect devourer": "ghoul",
  doppelganger: "bandit",
  "giant crocodile": "owlbear",
  crocodile: "wolf",
  "black bear": "wolf",
  "brown bear": "owlbear",
  "giant toad": "wolf",
  "giant frog": "giant-rat",
  "flying sword": "skeleton",
  "animated armor": "skeleton",
  "rug of smothering": "mimic",
  "black pudding": "gelatinous-cube",
  "ochre jelly": "gelatinous-cube",
  "gray ooze": "gelatinous-cube",
  lizardfolk: "orc",
  sahuagin: "orc",
  duergar: "hobgoblin",
  drow: "hobgoblin",
  gnome: "kobold",
  worg: "dire-wolf",
  "hell hound": "dire-wolf",
  "young red dragon": "red-dragon-wyrmling",
  wyvern: "owlbear",
  manticore: "owlbear",
  harpy: "goblin",
  hag: "ghoul",
  "green hag": "ghoul",
  mummy: "zombie",
  "vampire spawn": "ghoul",
};

const plural = (w: string) =>
  w.endsWith("f")
    ? `${w.slice(0, -1)}ves|${w}s`
    : w.endsWith("y")
      ? `${w.slice(0, -1)}ies`
      : w.endsWith("s")
        ? `${w}es`
        : `${w}s`;

const CREATURE_RE = new RegExp(
  `\\b(${Object.keys(NUMBER_WORDS)
    .sort((a, b) => b.length - a.length)
    .join(
      "|",
    )}|\\d{1,2})\\s+(?:(?:hostile|hungry|angry|armed|young|adult|giant|enormous|hulking|[a-z]+-armed)\\s+)?(${Object.keys(
    CREATURES,
  )
    .sort((a, b) => b.length - a.length)
    .map(
      (c) =>
        `${c}|${c
          .split(" ")
          .map((p, i, all) => (i === all.length - 1 ? `(?:${plural(p)})` : p))
          .join(" ")}`,
    )
    .join("|")})\\b`,
  "gi",
);

const COMBAT =
  /\b(attack\w*|fights?|fighting|initiative|hostile|ambush\w*|combat|charges?|lunge|fall upon|leaps? at|surprise[sd]?|battle|brawl|kill|slay|lurk\w*|patrol\w*|guarding|defend\w*)\b/i;

const DM_WORDS =
  /\b(the characters?|the party|DC \d+|\bcheck\b|saving throw|hit points|appendix|chapter \d|see page|page \d+|initiative|the DM|if the (characters|party|players)|NPC|stat block|XP|challenge rating|area [A-Z]{0,2}\d)/i;

/** Text the book means to be read to the players, rather than the DM's notes. */
export function isReadAloud(text: string, before?: string): boolean {
  if (DM_WORDS.test(text)) return false;
  const words = text.split(/\s+/).length;
  if (words < 12) return false;
  const you = (text.match(/\byou(r|rs|rself|'ve|'re|'ll)?\b/gi) ?? []).length;
  const leadIn = !!before && /:\s*$/.test(before);
  return leadIn || you >= Math.max(1, words / 60);
}

export const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Foes named in the DM's notes with a count ("four thugs", "a troll ... attacks"). */
export function encountersIn(text: string): Scene["encounters"] {
  const found = new Map<string, { monsterId: string; count: number; note: string }>();
  for (const para of text.split(/\n+/))
    for (const sentence of para.split(/(?<=[.!?])\s+/)) {
      for (const m of sentence.matchAll(CREATURE_RE)) {
        const word = m[1]!.toLowerCase();
        const count = /^\d+$/.test(word) ? Number(word) : (NUMBER_WORDS[word] ?? 1);
        // "a guard" or "an orc" alone is often just mentioned; a fight needs a cue.
        // Foes the text only mentions ("a gang of five doppelgangers") are not a fight.
        if (!COMBAT.test(para)) continue;
        const name = m[2]!.toLowerCase();
        const key = Object.keys(CREATURES).find((c) =>
          new RegExp(`^${c.replace(/\w+$/, (w) => `(?:${w}|${plural(w)})`)}$`).test(name),
        );
        if (!key) continue;
        const prev = found.get(key);
        if (!prev || prev.count < count)
          found.set(key, {
            monsterId: CREATURES[key]!,
            count: Math.min(30, Math.max(1, count)),
            note: key,
          });
      }
    }
  return [...found.values()].slice(0, 8);
}
