/**
 * Procedural battle maps. Pure and seeded: the same kind and seed always give
 * the same map, so the server only stores (kind, seed) and every screen draws
 * the identical board.
 */
import { seededRng, type Rng } from "@dnd/rules-engine";
import { normalizePlan, type FeatureType, type MapPlan } from "./plan.js";

export * from "./plan.js";

export const T = {
  rock: 0,
  floor: 1,
  door: 3,
  water: 4,
  deep: 5,
  tree: 6,
  grass: 7,
  road: 8,
  building: 9,
  rubble: 10,
  stairs: 11,
} as const;
export type Tile = (typeof T)[keyof typeof T];
export type MapKind = "dungeon" | "cave" | "town" | "wilderness";

export interface Pt {
  x: number;
  y: number;
}
export interface Rect extends Pt {
  w: number;
  h: number;
}
export interface Feature extends Pt {
  type: FeatureType;
}

export interface GameMap {
  kind: MapKind;
  seed: number;
  width: number;
  height: number;
  tiles: Tile[];
  rooms: Rect[];
  /** Where the party enters, best first. */
  start: Pt[];
  /** Good places for foes, best first. */
  foes: Pt[];
  lights: (Pt & { radius: number })[];
  features: Feature[];
  /** The scene plan the map was made from, if any. */
  plan?: MapPlan;
  /** How well lit the place is (from the plan); screens pick their mood from it. */
  light?: "dark" | "dim" | "bright";
}

const W = 48;
const H = 34;

export function tileAt(m: GameMap, x: number, y: number): Tile {
  if (x < 0 || y < 0 || x >= m.width || y >= m.height) return T.rock;
  return m.tiles[y * m.width + x]!;
}

/** Can a creature stand here? (Shallow water and rubble are difficult terrain, but passable.) */
export function isPassable(t: Tile): boolean {
  return (
    t === T.floor ||
    t === T.door ||
    t === T.water ||
    t === T.grass ||
    t === T.road ||
    t === T.rubble ||
    t === T.stairs
  );
}

/** Does this tile block sight? */
export function blocksSight(t: Tile): boolean {
  return t === T.rock || t === T.building || t === T.tree;
}

export function isDifficult(t: Tile): boolean {
  return t === T.water || t === T.rubble;
}

function blank(fill: Tile): Tile[] {
  return new Array<Tile>(W * H).fill(fill);
}

const ri = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

function set(tiles: Tile[], x: number, y: number, t: Tile) {
  if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = t;
}
function get(tiles: Tile[], x: number, y: number): Tile {
  return x >= 0 && y >= 0 && x < W && y < H ? tiles[y * W + x]! : T.rock;
}

const centre = (r: Rect): Pt => ({ x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) });

function carveCorridor(tiles: Tile[], a: Pt, b: Pt, rng: Rng) {
  const horizontalFirst = rng() < 0.5;
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const dx = Math.sign(x1 - x0);
    const dy = Math.sign(y1 - y0);
    let x = x0;
    let y = y0;
    for (;;) {
      if (get(tiles, x, y) === T.rock) set(tiles, x, y, T.floor);
      if (x === x1 && y === y1) break;
      x += dx;
      y += dy;
    }
  };
  if (horizontalFirst) {
    line(a.x, a.y, b.x, a.y);
    line(b.x, a.y, b.x, b.y);
  } else {
    line(a.x, a.y, a.x, b.y);
    line(a.x, b.y, b.x, b.y);
  }
}

/** Room-and-corridor dungeon from binary space partitioning. */
function dungeon(rng: Rng, plan: MapPlan = {}): Omit<GameMap, "kind" | "seed"> {
  const tiles = blank(T.rock);
  const leaves: Rect[] = [];
  const [minH, minW, maxDepth] =
    plan.size === "small" ? [14, 16, 1] : plan.size === "large" ? [11, 12, 5] : [14, 16, 4];
  const split = (r: Rect, depth: number) => {
    const canH = r.h >= minH;
    const canV = r.w >= minW;
    if (depth > maxDepth || (!canH && !canV)) return leaves.push(r);
    const vertical = canV && (!canH || r.w / r.h > 1.2 || (r.h / r.w <= 1.2 && rng() < 0.5));
    if (vertical) {
      const cut = ri(rng, Math.floor(r.w * 0.35), Math.floor(r.w * 0.65));
      split({ x: r.x, y: r.y, w: cut, h: r.h }, depth + 1);
      split({ x: r.x + cut, y: r.y, w: r.w - cut, h: r.h }, depth + 1);
    } else {
      const cut = ri(rng, Math.floor(r.h * 0.35), Math.floor(r.h * 0.65));
      split({ x: r.x, y: r.y, w: r.w, h: cut }, depth + 1);
      split({ x: r.x, y: r.y + cut, w: r.w, h: r.h - cut }, depth + 1);
    }
  };
  // A small place uses the middle of the sheet, so the camera can come in close.
  split(
    plan.size === "small"
      ? { x: 8, y: 6, w: W - 16, h: H - 12 }
      : { x: 1, y: 1, w: W - 2, h: H - 2 },
    0,
  );
  const rooms = leaves.map((l) => {
    const w = ri(rng, Math.max(4, Math.floor(l.w * 0.5)), Math.max(4, l.w - 3));
    const h = ri(rng, Math.max(4, Math.floor(l.h * 0.5)), Math.max(4, l.h - 3));
    return {
      x: l.x + ri(rng, 1, Math.max(1, l.w - w - 1)),
      y: l.y + ri(rng, 1, Math.max(1, l.h - h - 1)),
      w,
      h,
    };
  });
  for (const r of rooms)
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) set(tiles, x, y, T.floor);
  // Connect rooms in BSP order (neighbours), then add one loop for interesting routes.
  for (let i = 1; i < rooms.length; i++)
    carveCorridor(tiles, centre(rooms[i - 1]!), centre(rooms[i]!), rng);
  if (rooms.length > 3)
    carveCorridor(tiles, centre(rooms[0]!), centre(rooms[ri(rng, 2, rooms.length - 1)]!), rng);
  // Doors: corridor tiles in a room's doorway (floor with rock on both sides across, room on one side).
  for (const r of rooms) {
    const ring: Pt[] = [];
    for (let x = r.x; x < r.x + r.w; x++) ring.push({ x, y: r.y - 1 }, { x, y: r.y + r.h });
    for (let y = r.y; y < r.y + r.h; y++) ring.push({ x: r.x - 1, y }, { x: r.x + r.w, y });
    for (const p of ring) {
      if (get(tiles, p.x, p.y) !== T.floor) continue;
      const horiz = get(tiles, p.x - 1, p.y) === T.rock && get(tiles, p.x + 1, p.y) === T.rock;
      const vert = get(tiles, p.x, p.y - 1) === T.rock && get(tiles, p.x, p.y + 1) === T.rock;
      if ((horiz || vert) && rng() < 0.7) set(tiles, p.x, p.y, T.door);
    }
  }
  // Order rooms by distance from the first so the far room holds the foes.
  const s0 = centre(rooms[0]!);
  const byDist = [...rooms].sort((a, b) => dist(centre(a), s0) - dist(centre(b), s0));
  const startRoom = byDist[0]!;
  const lairRoom = byDist.at(-1)!;
  set(tiles, startRoom.x, startRoom.y, T.stairs);
  const features: Feature[] = [];
  const lights: GameMap["lights"] = [];
  for (const r of rooms) {
    if (r === lairRoom) {
      const c = centre(r);
      features.push({ ...c, type: "altar" });
      // A flooded lair: shallow water around the edges.
      for (let y = r.y; y < r.y + r.h; y++)
        for (let x = r.x; x < r.x + r.w; x++)
          if (
            (x === r.x || y === r.y || x === r.x + r.w - 1 || y === r.y + r.h - 1) &&
            rng() < 0.6 &&
            plan.water !== "none"
          )
            set(tiles, x, y, T.water);
    } else if (r !== startRoom) {
      const roll = rng();
      const p = { x: ri(rng, r.x + 1, r.x + r.w - 2), y: ri(rng, r.y + 1, r.y + r.h - 2) };
      if (roll < 0.3) features.push({ ...p, type: "chest" });
      else if (roll < 0.5) features.push({ ...p, type: "statue" });
      else if (roll < 0.7) set(tiles, p.x, p.y, T.rubble);
      if (r.w >= 7 && r.h >= 6 && rng() < 0.5) {
        features.push(
          { x: r.x + 1, y: r.y + 1, type: "pillar" },
          { x: r.x + r.w - 2, y: r.y + r.h - 2, type: "pillar" },
        );
      }
    }
    lights.push({ ...centre(r), radius: Math.max(r.w, r.h) / 2 + 2 });
  }
  return {
    width: W,
    height: H,
    tiles,
    rooms,
    start: cellsIn(tiles, startRoom).filter((p) => !(p.x === startRoom.x && p.y === startRoom.y)),
    foes: cellsIn(tiles, lairRoom).sort(
      (a, b) => dist(a, centre(lairRoom)) - dist(b, centre(lairRoom)),
    ),
    lights,
    features,
  };
}

/** Natural caverns from cellular automata, keeping the largest connected region. */
function cave(rng: Rng, plan: MapPlan = {}): Omit<GameMap, "kind" | "seed"> {
  let tiles = blank(T.rock);
  const fill = plan.size === "large" ? 0.6 : 0.55;
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) if (rng() < fill) set(tiles, x, y, T.floor);
  for (let step = 0; step < 5; step++) {
    const next = blank(T.rock);
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        let walls = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) if (get(tiles, x + dx, y + dy) === T.rock) walls++;
        set(next, x, y, walls >= 5 ? T.rock : T.floor);
      }
    tiles = next;
  }
  let region = largestRegion(tiles);
  if (plan.size === "small") region = nearCentre(region, 180);
  tiles = tiles.map((t, i) => (region.has(i) ? t : T.rock));
  // Underground pools.
  const cells = [...region].map((i) => ({ x: i % W, y: Math.floor(i / W) }));
  const pools = plan.water === "none" ? 0 : plan.water === "lots" ? 6 : 3;
  for (let k = 0; k < pools; k++) {
    const c = cells[Math.floor(rng() * cells.length)]!;
    const r = ri(rng, 2, 3);
    for (const p of cells)
      if (dist(p, c) <= r) set(tiles, p.x, p.y, dist(p, c) <= r - 1.5 ? T.deep : T.water);
  }
  const passable = cells.filter((p) => isPassable(get(tiles, p.x, p.y)));
  const left = [...passable].sort((a, b) => a.x - b.x || a.y - b.y);
  const s = left[0]!;
  const far = [...passable].sort((a, b) => dist(b, s) - dist(a, s));
  const f = far[0]!;
  return {
    width: W,
    height: H,
    tiles,
    rooms: [],
    start: [...passable].sort((a, b) => dist(a, s) - dist(b, s)).slice(0, 12),
    foes: [...passable].sort((a, b) => dist(a, f) - dist(b, f)).slice(0, 12),
    lights: [{ ...f, radius: 6 }],
    features: [{ ...f, type: "campfire" }],
  };
}

/** A small walled-less village: crossing roads, houses with doors, a well. */
function town(rng: Rng, plan: MapPlan = {}): Omit<GameMap, "kind" | "seed"> {
  const houses =
    plan.size === "small" || plan.density === "sparse"
      ? 6
      : plan.size === "large" || plan.density === "dense"
        ? 18
        : 12;
  const tiles = blank(T.grass);
  const roadY = ri(rng, 14, 19);
  const roadX = ri(rng, 20, 27);
  for (let x = 0; x < W; x++)
    for (let d = 0; d < 2; d++)
      set(tiles, x, roadY + d + (x % 9 === 0 && rng() < 0.4 ? 1 : 0) - 0, T.road);
  for (let y = 0; y < H; y++) for (let d = 0; d < 2; d++) set(tiles, roadX + d, y, T.road);
  const rooms: Rect[] = [];
  for (let attempt = 0; attempt < 120 && rooms.length < houses; attempt++) {
    const w = ri(rng, 4, 7);
    const h = ri(rng, 3, 5);
    const x = ri(rng, 1, W - w - 1);
    const y = ri(rng, 1, H - h - 1);
    const r = { x, y, w, h };
    let clear = true;
    for (let yy = y - 1; yy <= y + h && clear; yy++)
      for (let xx = x - 1; xx <= x + w && clear; xx++)
        if (get(tiles, xx, yy) !== T.grass) clear = false;
    if (!clear) continue;
    rooms.push(r);
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) set(tiles, xx, yy, T.building);
    // Door on the side facing the main road.
    const dy = y + h <= roadY ? y + h - 1 : y;
    set(tiles, x + Math.floor(w / 2), dy, T.door);
  }
  const trees = plan.density === "dense" ? 70 : plan.density === "sparse" ? 15 : 40;
  for (let k = 0; k < trees; k++) {
    const x = ri(rng, 0, W - 1);
    const y = ri(rng, 0, H - 1);
    if (get(tiles, x, y) === T.grass) set(tiles, x, y, T.tree);
  }
  const plaza = { x: roadX + 3, y: roadY + 3 };
  return {
    width: W,
    height: H,
    tiles,
    rooms,
    start: ringAround(tiles, { x: 2, y: roadY }, 10),
    foes: ringAround(tiles, { x: W - 3, y: roadY }, 10),
    lights: [{ ...plaza, radius: 8 }],
    features: [
      { ...plaza, type: "well" },
      ...rooms
        .slice(0, 3)
        .map((r) => ({ x: r.x - 1, y: r.y, type: "barrel" as const }))
        .filter((p) => get(tiles, p.x, p.y) === T.grass),
    ],
  };
}

/** Open country: woods and ponds from smoothed noise, a winding road east to west. */
function wilderness(rng: Rng, plan: MapPlan = {}): Omit<GameMap, "kind" | "seed"> {
  const woods = plan.density === "dense" ? 0.6 : plan.density === "sparse" ? 0.82 : 0.72;
  const [deepAt, waterAt] =
    plan.water === "none" ? [-1, -1] : plan.water === "lots" ? [0.24, 0.34] : [0.16, 0.24];
  const coarse: number[][] = Array.from({ length: Math.ceil(H / 4) + 2 }, () =>
    Array.from({ length: Math.ceil(W / 4) + 2 }, () => rng()),
  );
  const noise = (x: number, y: number) => {
    const gx = x / 4;
    const gy = y / 4;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const s = (t: number) => t * t * (3 - 2 * t);
    const c = (i: number, j: number) => coarse[j]![i]!;
    const a = c(x0, y0) + (c(x0 + 1, y0) - c(x0, y0)) * s(fx);
    const b = c(x0, y0 + 1) + (c(x0 + 1, y0 + 1) - c(x0, y0 + 1)) * s(fx);
    return a + (b - a) * s(fy);
  };
  const tiles = blank(T.grass);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const n = noise(x, y);
      set(
        tiles,
        x,
        y,
        n > woods
          ? T.tree
          : n < deepAt
            ? T.deep
            : n < waterAt
              ? T.water
              : rng() < 0.05
                ? T.tree
                : T.grass,
      );
    }
  let y = ri(rng, 10, H - 10);
  for (let x = 0; x < W; x++) {
    if (rng() < 0.3) y = Math.max(3, Math.min(H - 4, y + (rng() < 0.5 ? -1 : 1)));
    set(tiles, x, y, T.road);
    set(tiles, x, y + 1, T.road);
  }
  const roadAt = (x: number) => {
    for (let yy = 0; yy < H; yy++) if (get(tiles, x, yy) === T.road) return { x, y: yy };
    return { x, y: Math.floor(H / 2) };
  };
  const camp = roadAt(W - 6);
  return {
    width: W,
    height: H,
    tiles,
    rooms: [],
    start: ringAround(tiles, roadAt(2), 10),
    foes: ringAround(tiles, camp, 10),
    lights: [{ ...camp, radius: 7 }],
    features: [{ x: camp.x, y: Math.max(0, camp.y - 2), type: "campfire" }],
  };
}

/** The part of a region within reach of its middle: a smaller, tighter cave. */
function nearCentre(region: Set<number>, keep: number): Set<number> {
  const cells = [...region];
  if (cells.length <= keep) return region;
  const cx = cells.reduce((a, i) => a + (i % W), 0) / cells.length;
  const cy = cells.reduce((a, i) => a + Math.floor(i / W), 0) / cells.length;
  const start = cells.reduce((best, i) =>
    Math.hypot((i % W) - cx, Math.floor(i / W) - cy) <
    Math.hypot((best % W) - cx, Math.floor(best / W) - cy)
      ? i
      : best,
  );
  // Breadth-first from the middle keeps it connected.
  const out = new Set<number>([start]);
  const queue = [start];
  while (queue.length && out.size < keep) {
    const i = queue.shift()!;
    for (const d of [1, -1, W, -W]) {
      const j = i + d;
      if (region.has(j) && !out.has(j)) {
        out.add(j);
        queue.push(j);
      }
    }
  }
  return out;
}

function dist(a: Pt, b: Pt) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function cellsIn(tiles: Tile[], r: Rect): Pt[] {
  const out: Pt[] = [];
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) if (isPassable(get(tiles, x, y))) out.push({ x, y });
  return out;
}

function ringAround(tiles: Tile[], c: Pt, n: number): Pt[] {
  const out: Pt[] = [];
  for (let r = 0; r < 8 && out.length < n; r++)
    for (let y = c.y - r; y <= c.y + r; y++)
      for (let x = c.x - r; x <= c.x + r; x++)
        if (
          Math.max(Math.abs(x - c.x), Math.abs(y - c.y)) === r &&
          isPassable(get(tiles, x, y)) &&
          out.length < n
        )
          out.push({ x, y });
  return out;
}

function largestRegion(tiles: Tile[]): Set<number> {
  const seen = new Set<number>();
  let best = new Set<number>();
  for (let i = 0; i < tiles.length; i++) {
    if (seen.has(i) || !isPassable(tiles[i]!)) continue;
    const region = new Set<number>([i]);
    const queue = [i];
    seen.add(i);
    while (queue.length) {
      const j = queue.pop()!;
      const x = j % W;
      const y = Math.floor(j / W);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        const k = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(k) || !isPassable(tiles[k]!))
          continue;
        seen.add(k);
        region.add(k);
        queue.push(k);
      }
    }
    if (region.size > best.size) best = region;
  }
  return best;
}

/**
 * The same kind, seed and plan always give the same map. Without a plan (or
 * with an empty one) the map is exactly what earlier versions made, so saved
 * games keep their boards.
 */
export function generateMap(kind: string, seed: number, rawPlan?: unknown): GameMap {
  const k: MapKind = kind === "cave" || kind === "town" || kind === "wilderness" ? kind : "dungeon";
  const plan = normalizePlan(rawPlan);
  const rng = seededRng(seed);
  const body =
    k === "cave"
      ? cave(rng, plan)
      : k === "town"
        ? town(rng, plan)
        : k === "wilderness"
          ? wilderness(rng, plan)
          : dungeon(rng, plan);
  const map: GameMap = { kind: k, seed, ...body };
  if (Object.keys(plan).length === 0) return map;
  applyPlan(map, plan, seededRng((seed ^ 0x5eed5eed) >>> 0));
  return { ...map, plan, ...(plan.light ? { light: plan.light } : {}) };
}

/** Water, light and the things a scene asks for, added after the layout is made. */
function applyPlan(m: GameMap, plan: MapPlan, rng: Rng) {
  const tiles = m.tiles;
  const key = (p: Pt) => `${p.x},${p.y}`;
  const reserved = new Set([...m.start.slice(0, 8), ...m.foes.slice(0, 4)].map(key));
  const open = () => {
    const out: Pt[] = [];
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const t = get(tiles, x, y);
        if ((t === T.floor || t === T.grass) && !reserved.has(`${x},${y}`)) out.push({ x, y });
      }
    return out;
  };
  // Water
  if (plan.water === "none")
    for (let i = 0; i < tiles.length; i++)
      if (tiles[i] === T.water || tiles[i] === T.deep)
        tiles[i] = m.kind === "town" || m.kind === "wilderness" ? T.grass : T.floor;
  if (plan.water === "lots" && m.kind !== "wilderness") {
    const cells = open();
    const pools = m.kind === "town" ? 2 : 4;
    // The first pool is close to where the party arrives, so a flooded place looks flooded.
    const arrive = m.start[0];
    const nearby = arrive ? cells.filter((p) => dist(p, arrive) >= 4 && dist(p, arrive) <= 8) : [];
    for (let k = 0; k < pools && cells.length; k++) {
      const from = k === 0 && nearby.length ? nearby : cells;
      const c = from[Math.floor(rng() * from.length)]!;
      const r = ri(rng, 2, 3);
      for (const p of cells)
        if (dist(p, c) <= r && !reserved.has(key(p)))
          set(tiles, p.x, p.y, dist(p, c) <= r - 1.5 ? T.deep : T.water);
    }
  }
  // Light
  if (plan.light === "dark") m.lights = m.kind === "dungeon" ? m.lights.slice(-1) : [];
  if (plan.light === "bright" && m.kind === "dungeon")
    for (const r of m.rooms) m.lights.push({ x: r.x + 1, y: r.y + 1, radius: Math.max(r.w, r.h) });
  // Clutter indoors
  if (plan.density === "dense" && (m.kind === "dungeon" || m.kind === "cave")) {
    const cells = open();
    for (let k = 0; k < 10 && cells.length; k++) {
      const c = cells.splice(Math.floor(rng() * cells.length), 1)[0]!;
      if (rng() < 0.5) set(tiles, c.x, c.y, T.rubble);
      else m.features.push({ ...c, type: rng() < 0.5 ? "crates" : "barrel" });
    }
  }
  // Things the scene asks for
  const taken = new Set(m.features.map(key));
  const lair = m.foes[0];
  for (const type of plan.features ?? []) {
    if (m.features.some((f) => f.type === type)) continue;
    let cells = open().filter((p) => !taken.has(key(p)));
    // The grand pieces sit where the foes wait; the rest near where the party
    // arrives, so the place looks like its description from the first moment.
    const grand = type === "altar" || type === "throne" || type === "statue";
    const near = grand ? lair : m.start[0];
    if (near && (grand || m.kind === "dungeon" || m.kind === "cave"))
      cells = cells
        .filter((p) => dist(p, near) >= (grand ? 0 : 2))
        .sort((a, b) => dist(a, near) - dist(b, near))
        .slice(0, grand ? 12 : 30);
    if (!cells.length) continue;
    const c = cells[Math.floor(rng() * cells.length)]!;
    taken.add(key(c));
    m.features.push({ ...c, type });
    if (type === "campfire") m.lights.push({ ...c, radius: 6 });
  }
}

/** Bresenham line of sight between cell centres. The end cell itself may be opaque (you see the wall). */
export function lineOfSight(m: GameMap, a: Pt, b: Pt): boolean {
  let x0 = a.x;
  let y0 = a.y;
  const dx = Math.abs(b.x - x0);
  const dy = -Math.abs(b.y - y0);
  const sx = x0 < b.x ? 1 : -1;
  const sy = y0 < b.y ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    if (x0 === b.x && y0 === b.y) return true;
    if (!(x0 === a.x && y0 === a.y) && blocksSight(tileAt(m, x0, y0))) return false;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

/** Cells visible from a point within a radius (in cells). */
export function visibleFrom(m: GameMap, from: Pt, radius: number): Pt[] {
  const out: Pt[] = [];
  const r = Math.ceil(radius);
  for (let y = from.y - r; y <= from.y + r; y++)
    for (let x = from.x - r; x <= from.x + r; x++) {
      if (x < 0 || y < 0 || x >= m.width || y >= m.height) continue;
      if (dist({ x, y }, from) > radius) continue;
      if (lineOfSight(m, from, { x, y })) out.push({ x, y });
    }
  return out;
}

/** Shortest walking path (4-way + diagonals, no corner cutting) or null. */
export function findPath(
  m: GameMap,
  a: Pt,
  b: Pt,
  blocked: (p: Pt) => boolean = () => false,
): Pt[] | null {
  const key = (p: Pt) => p.y * m.width + p.x;
  const prev = new Map<number, number>();
  const start = key(a);
  const goal = key(b);
  const queue = [start];
  prev.set(start, -1);
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === goal) break;
    const x = cur % m.width;
    const y = Math.floor(cur / m.width);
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
      const k = ny * m.width + nx;
      if (prev.has(k) || !isPassable(tileAt(m, nx, ny))) continue;
      if (dx && dy && (!isPassable(tileAt(m, x + dx, y)) || !isPassable(tileAt(m, x, y + dy))))
        continue;
      if (k !== goal && blocked({ x: nx, y: ny })) continue;
      prev.set(k, cur);
      queue.push(k);
    }
  }
  if (!prev.has(goal)) return null;
  const path: Pt[] = [];
  for (let k = goal; k !== -1; k = prev.get(k)!)
    path.push({ x: k % m.width, y: Math.floor(k / m.width) });
  return path.reverse();
}
