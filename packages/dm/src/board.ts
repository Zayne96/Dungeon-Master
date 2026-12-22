/**
 * Where everyone stands and how far they can walk. Pure and shared, so the
 * host that referees a move and the phone that previews it always agree.
 */
import type { CampaignState } from "@dnd/rules-engine";
import {
  generateMap,
  isDifficult,
  isPassable,
  tileAt,
  visibleFrom,
  type GameMap,
  type Pt,
} from "@dnd/mapgen";

/** How far heroes see, in squares. */
export const SIGHT = { dungeon: 9, cave: 8, town: 16, wilderness: 16 } as const;

export const cellKey = (p: Pt) => `${p.x},${p.y}`;
/** Distance in feet; diagonals count as one square. */
export const feetBetween = (a: Pt, b: Pt) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;

let lastMap: { key: string; map: GameMap } | null = null;
/** The scene's board, or null where the scene has none. */
export function mapOf(s: CampaignState): GameMap | null {
  const m = s.scene?.map;
  if (!m) return null;
  const key = JSON.stringify(m);
  if (lastMap?.key !== key) lastMap = { key, map: generateMap(m.kind, m.seed, m.plan) };
  return lastMap.map;
}

/** Squares in sight of the way in, a few strides off: where foes appear. */
export function spotsNear(m: GameMap, party: number, lo = 3, hi = 6): Pt[] {
  const from = m.start.slice(0, Math.max(1, party));
  if (!from.length) return [];
  const seen = new Map<string, Pt>();
  for (const h of from) for (const c of visibleFrom(m, h, SIGHT[m.kind])) seen.set(cellKey(c), c);
  const d = (c: Pt) => Math.min(...from.map((h) => Math.hypot(h.x - c.x, h.y - c.y)));
  const want = (lo + hi) / 2;
  return [...seen.values()]
    .filter((c) => isPassable(tileAt(m, c.x, c.y)) && d(c) >= lo && d(c) <= hi)
    .sort((a, b) => Math.abs(d(a) - want) - Math.abs(d(b) - want) || a.y - b.y || a.x - b.x);
}

/** Where everyone stands: saved positions, else the map's entry and lair spots. */
export function boardPositions(m: GameMap, s: CampaignState): Record<string, Pt> {
  const out: Record<string, Pt> = {};
  const taken = new Set<string>();
  const put = (id: string, p: Pt) => {
    out[id] = p;
    taken.add(cellKey(p));
  };
  const party = Object.keys(s.party);
  const all = [...party, ...Object.keys(s.monsters)];
  for (const id of all) if (s.positions[id]) put(id, s.positions[id]);
  // A hero who has not moved keeps the same entry square whoever else walks off.
  party.forEach((id, i) => {
    if (out[id]) return;
    const own = m.start[i];
    put(
      id,
      own && !taken.has(cellKey(own))
        ? own
        : (m.start.find((q) => !taken.has(cellKey(q))) ?? m.start[0] ?? { x: 0, y: 0 }),
    );
  });
  if (all.some((id) => !out[id])) {
    const spots = [...spotsNear(m, party.length), ...m.foes];
    for (const id of all)
      if (!out[id])
        put(id, spots.find((q) => !taken.has(cellKey(q))) ?? spots[0] ?? { x: 0, y: 0 });
  }
  return out;
}

export function visibleSet(m: GameMap, s: CampaignState, pos: Record<string, Pt>): Set<string> {
  const vis = new Set<string>();
  for (const id of Object.keys(s.party)) {
    const p = pos[id];
    if (p) for (const c of visibleFrom(m, p, SIGHT[m.kind])) vis.add(cellKey(c));
  }
  return vis;
}

export interface Reach {
  /** Feet to each square that can be walked to. */
  cost: Map<string, number>;
  /** The cheapest path to a square, starting square included. */
  path(to: Pt): Pt[] | null;
}

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/** Every square within `feet`; difficult ground costs double, corners are not cut. */
export function reachFrom(
  m: GameMap,
  from: Pt,
  feet: number,
  /** Squares that cannot be entered at all (foes). */
  blocked: (p: Pt) => boolean = () => false,
): Reach {
  const cost = new Map<string, number>([[cellKey(from), 0]]);
  const prev = new Map<string, Pt>();
  // Costs are multiples of 5 or 10, so buckets replace a priority queue.
  const buckets: Pt[][] = [[from]];
  for (let i = 0; i < buckets.length; i++)
    for (const p of buckets[i] ?? []) {
      if (cost.get(cellKey(p)) !== i * 5) continue;
      for (const [dx, dy] of STEPS) {
        const q = { x: p.x + dx, y: p.y + dy };
        const t = tileAt(m, q.x, q.y);
        if (!isPassable(t) || blocked(q)) continue;
        if (
          dx &&
          dy &&
          (!isPassable(tileAt(m, p.x + dx, p.y)) || !isPassable(tileAt(m, p.x, p.y + dy)))
        )
          continue;
        const c = i * 5 + (isDifficult(t) ? 10 : 5);
        if (c > feet || c >= (cost.get(cellKey(q)) ?? Infinity)) continue;
        cost.set(cellKey(q), c);
        prev.set(cellKey(q), p);
        (buckets[c / 5] ??= []).push(q);
      }
    }
  return {
    cost,
    path(to) {
      if (!cost.has(cellKey(to))) return null;
      const out = [to];
      for (let p = prev.get(cellKey(to)); p; p = prev.get(cellKey(p))) out.push(p);
      return out.reverse();
    },
  };
}

/** Feet a hero may still walk this turn (free roaming outside a fight). */
export function feetLeft(s: CampaignState, id: string, speed: number): number {
  if (!s.combat) return Infinity;
  if (s.combat.order[s.combat.turn]?.id !== id) return 0;
  if ((s.party[id]?.hp.current ?? 0) <= 0) return 0;
  const b = s.combat.budget;
  return Math.max(0, speed + (b?.dash ?? 0) - (b?.moved ?? 0));
}
