import type { AbilityScores } from "./abilities.js";
import type { DamageType } from "./hitpoints.js";
import type { Condition } from "./conditions.js";
import type { Trait } from "./model.js";

export interface MonsterAction {
  name: string;
  description?: string;
  /** Weapon or spell attack bonus. */
  attackBonus?: number;
  damage?: string;
  damageType?: DamageType;
  /** e.g. "5 ft" or "80/320 ft". */
  reach?: string;
  save?: { ability: keyof AbilityScores; dc: number; onSave?: "half" | "none" };
  /** Recharge 5-6, etc. */
  recharge?: string;
}

export interface Monster {
  id: string;
  name: string;
  size: "Tiny" | "Small" | "Medium" | "Large" | "Huge" | "Gargantuan";
  type: string;
  alignment: string;
  ac: number;
  acNote?: string;
  hp: string;
  speed: string;
  scores: AbilityScores;
  savingThrows?: Partial<AbilityScores>;
  skills?: Record<string, number>;
  resistances?: DamageType[];
  immunities?: DamageType[];
  vulnerabilities?: DamageType[];
  conditionImmunities?: Condition[];
  senses: string;
  languages: string;
  cr: string;
  traits?: Trait[];
  actions: MonsterAction[];
  /** A short line for the DM and the bestiary card. */
  summary?: string;
  source?: { pack: string; attribution?: string };
}

const CR_XP: Record<string, number> = {
  "0": 10,
  "1/8": 25,
  "1/4": 50,
  "1/2": 100,
  "1": 200,
  "2": 450,
  "3": 700,
  "4": 1100,
  "5": 1800,
  "6": 2300,
  "7": 2900,
  "8": 3900,
  "9": 5000,
  "10": 5900,
  "11": 7200,
  "12": 8400,
  "13": 10000,
  "14": 11500,
  "15": 13000,
  "16": 15000,
  "17": 18000,
  "18": 20000,
  "19": 22000,
  "20": 25000,
  "21": 33000,
  "22": 41000,
  "23": 50000,
  "24": 62000,
  "30": 155000,
};

export function xpForCr(cr: string): number {
  const xp = CR_XP[cr];
  if (xp === undefined) throw new RangeError(`unknown challenge rating ${cr}`);
  return xp;
}

/** Party XP thresholds per character level: [easy, medium, hard, deadly]. */
const THRESHOLDS: [number, number, number, number][] = [
  [25, 50, 75, 100],
  [50, 100, 150, 200],
  [75, 150, 225, 400],
  [125, 250, 375, 500],
  [250, 500, 750, 1100],
  [300, 600, 900, 1400],
  [350, 750, 1100, 1700],
  [450, 900, 1400, 2100],
  [550, 1100, 1600, 2400],
  [600, 1200, 1900, 2800],
  [800, 1600, 2400, 3600],
  [1000, 2000, 3000, 4500],
  [1100, 2200, 3400, 5100],
  [1250, 2500, 3800, 5700],
  [1400, 2800, 4300, 6400],
  [1600, 3200, 4800, 7200],
  [2000, 3900, 5900, 8800],
  [2100, 4200, 6300, 9500],
  [2400, 4900, 7300, 10900],
  [2800, 5700, 8500, 12700],
];

function multiplier(count: number): number {
  if (count <= 1) return 1;
  if (count === 2) return 1.5;
  if (count <= 6) return 2;
  if (count <= 10) return 2.5;
  if (count <= 14) return 3;
  return 4;
}

export type Difficulty = "trivial" | "easy" | "medium" | "hard" | "deadly";

/** Encounter difficulty from the party's levels and the monsters' challenge ratings. */
export function encounterDifficulty(
  partyLevels: number[],
  monsterCrs: string[],
): { adjustedXp: number; rawXp: number; difficulty: Difficulty } {
  const rawXp = monsterCrs.reduce((s, cr) => s + xpForCr(cr), 0);
  const adjustedXp = rawXp * multiplier(monsterCrs.length);
  const t = partyLevels.reduce<[number, number, number, number]>(
    (acc, l) => {
      const row = THRESHOLDS[Math.min(20, Math.max(1, l)) - 1]!;
      return [acc[0] + row[0], acc[1] + row[1], acc[2] + row[2], acc[3] + row[3]];
    },
    [0, 0, 0, 0],
  );
  const difficulty: Difficulty =
    adjustedXp >= t[3]
      ? "deadly"
      : adjustedXp >= t[2]
        ? "hard"
        : adjustedXp >= t[1]
          ? "medium"
          : adjustedXp >= t[0]
            ? "easy"
            : "trivial";
  return { adjustedXp, rawXp, difficulty };
}
