/** Pure helpers for the 3D board: which miniature plays whom, and where a hero can go. */
import { isDifficult, isPassable, tileAt, type GameMap, type Pt } from "@dnd/mapgen";

/** Which miniature stands for a hero of this class. */
export function heroModel(classId: string): string {
  if (/barbarian/.test(classId)) return "Barbarian";
  if (/fighter|paladin/.test(classId)) return "Knight";
  if (/rogue|monk/.test(classId)) return "Rogue_Hooded";
  if (/ranger|bard/.test(classId)) return "Rogue";
  return "Mage"; // wizard, sorcerer, warlock, cleric, druid
}

/** Which miniature stands for a foe. Until there are more packs, the skeleton family plays every part. */
export function foeModel(monsterId: string): { model: string; tint?: number } {
  if (/mage|cultist|priest|shaman|lich|warlock/.test(monsterId)) return { model: "Skeleton_Mage" };
  if (/zombie|ghoul|minion|kobold|rat|spider/.test(monsterId))
    return {
      model: "Skeleton_Minion",
      ...(/spider|rat/.test(monsterId) ? { tint: 0x5a4a3a } : {}),
    };
  if (/goblin|bandit|rogue|thief|assassin|scout|hobgoblin/.test(monsterId))
    return {
      model: "Skeleton_Rogue",
      ...(/goblin|hobgoblin/.test(monsterId) ? { tint: 0x7fa060 } : {}),
    };
  if (/wolf|owlbear|bear|ogre|orc|gnoll|bugbear|troll|dragon|sentinel|elemental/.test(monsterId))
    return {
      model: "Skeleton_Warrior",
      tint: /dragon/.test(monsterId)
        ? 0xc04a30
        : /sentinel|elemental|winter/.test(monsterId)
          ? 0x9fd4ff
          : /orc/.test(monsterId)
            ? 0x7f9a5a
            : 0xb08a6a,
    };
  return { model: "Skeleton_Warrior" };
}

/** Squares the hero can reach this turn, with difficult terrain costing double. */
export function reachable(m: GameMap, from: Pt, steps: number, blocked: (p: Pt) => boolean): Pt[] {
  const best = new Map<number, number>();
  const k = (x: number, y: number) => y * m.width + x;
  best.set(k(from.x, from.y), 0);
  const queue: [number, number, number][] = [[from.x, from.y, 0]];
  const out: Pt[] = [];
  while (queue.length) {
    queue.sort((a, b) => a[2] - b[2]);
    const [x, y, cost] = queue.shift()!;
    if (cost > (best.get(k(x, y)) ?? Infinity)) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const t = tileAt(m, nx, ny);
      if (!isPassable(t)) continue;
      if (dx && dy && (!isPassable(tileAt(m, x + dx, y)) || !isPassable(tileAt(m, x, y + dy))))
        continue;
      if (blocked({ x: nx, y: ny })) continue;
      const c = cost + (isDifficult(t) ? 2 : 1);
      if (c > steps || c >= (best.get(k(nx, ny)) ?? Infinity)) continue;
      if (!best.has(k(nx, ny))) out.push({ x: nx, y: ny });
      best.set(k(nx, ny), c);
      queue.push([nx, ny, c]);
    }
  }
  return out;
}
