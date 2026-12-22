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

/** A piece for someone in the story. The same name is always the same figure. */
export function folkModel(name: string): { model: string; tint?: number } {
  const TINTS = [0xffffff, 0xe8d8c0, 0xd8c8b8, 0xf0e0d0, 0xc8d0d8];
  let h = 7;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const tint = TINTS[h % TINTS.length]!;
  const model = /captain|guard|knight|sergeant|soldier|sheriff|ser\b|sir\b/i.test(name)
    ? "Knight"
    : /elder|mage|wizard|witch|priest|abbot|sage|sister|brother|daughter|lady/i.test(name)
      ? "Mage"
      : /hunter|scout|stranger|hooded|thief/i.test(name)
        ? "Rogue_Hooded"
        : ["Rogue", "Barbarian", "Mage"][h % 3]!;
  return { model, tint };
}

/** The colour a spell burns with, or undefined for plain steel. */
export function spellColor(name: string | undefined): number | undefined {
  if (!name) return undefined;
  const n = name.toLowerCase();
  if (/crossbow|\bbow\b|dart|sword|axe|staff|dagger|mace|spear|hammer|club|sling/.test(n))
    return undefined;
  if (/fire|flame|burn|scorch|hellish/.test(n)) return 0xff7a2a;
  if (/frost|ice|cold|snow/.test(n)) return 0x8fe0ff;
  if (/shock|lightning|thunder|witch bolt|call/.test(n)) return 0x9ab4ff;
  if (/poison|acid|vicious/.test(n)) return 0x9dff5a;
  if (/chill|necro|inflict|grave/.test(n)) return 0xb06aff;
  if (/sacred|guiding|radiant|holy|moon|bless/.test(n)) return 0xffe890;
  if (/missile|eldritch|charm|sleep|orb|word|hold|web|blindness/.test(n)) return 0xd08aff;
  return undefined;
}
