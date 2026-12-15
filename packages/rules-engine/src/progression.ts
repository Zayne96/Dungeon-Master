export const MAX_LEVEL = 20;

/** XP needed to reach each level (index = level). */
export const XP_THRESHOLDS = [
  0, 0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000,
  165000, 195000, 225000, 265000, 305000, 355000,
] as const;

export function proficiencyBonus(level: number): number {
  assertLevel(level);
  return 2 + Math.floor((level - 1) / 4);
}

export function levelForXp(xp: number): number {
  let level = 1;
  for (let l = 2; l <= MAX_LEVEL; l++) if (xp >= XP_THRESHOLDS[l]!) level = l;
  return level;
}

export function xpToNextLevel(xp: number): number | null {
  const level = levelForXp(xp);
  return level >= MAX_LEVEL ? null : XP_THRESHOLDS[level + 1]! - xp;
}

export function assertLevel(level: number): void {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL)
    throw new RangeError(`level must be 1-${MAX_LEVEL}, got ${level}`);
}
