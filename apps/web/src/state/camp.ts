/**
 * Before the story opens the party is at a camp: a fire in the woods that
 * each hero walks up to as their player sits down. Only for show, so nothing
 * of it is ever written to the game.
 */
import type { CampaignState } from "@dnd/rules-engine";
import { mapOf } from "@dnd/dm";
import { generateMap, isPassable, tileAt, type GameMap, type Pt } from "@dnd/mapgen";

/** Seats around the fire, in the order they are taken. */
const SEATS: Pt[] = [
  { x: -2, y: 1 },
  { x: 2, y: 1 },
  { x: 0, y: 2 },
  { x: -2, y: -1 },
  { x: 2, y: -1 },
  { x: 0, y: -2 },
  { x: -1, y: 2 },
  { x: 1, y: 2 },
];

/** The table as it looks while the party gathers. */
export function campOf(s: CampaignState): CampaignState {
  if (!s.gathering) return s;
  const camp = { ...s, scene: campScene(s.seed) };
  const map = mapOf(camp);
  const fire = map?.features.find((f) => f.type === "campfire");
  if (!map || !fire) return camp;
  const free = seatsAt(map, fire);
  const positions: Record<string, Pt> = {};
  Object.keys(s.party).forEach((id, i) => {
    positions[id] = free[i % Math.max(1, free.length)] ?? { x: fire.x + 1, y: fire.y };
  });
  // Everything near the light can be seen, seats taken or not
  const fog: Record<string, true> = {};
  for (let dx = -9; dx <= 9; dx++)
    for (let dy = -7; dy <= 7; dy++)
      if (Math.hypot(dx, dy * 1.3) <= 9) fog[`${fire.x + dx},${fire.y + dy}`] = true;
  return { ...camp, positions, fog };
}

const seatsAt = (map: GameMap, fire: Pt) =>
  SEATS.map((q) => ({ x: fire.x + q.x, y: fire.y + q.y })).filter((q) =>
    // A tree in front of a seat would hide whoever sits there
    [0, 1].every((down) => isPassable(tileAt(map, q.x, q.y + down))),
  );

let last: { seed: number; scene: NonNullable<CampaignState["scene"]> } | null = null;
/** A clearing with room for everyone: the first wood near the table's seed that has one. */
function campScene(seed: number) {
  if (last?.seed === seed) return last.scene;
  const make = (n: number) => ({
    title: "The camp",
    description: "A fire in the woods, the night before it all begins.",
    ambience: "forest",
    map: {
      kind: "wilderness",
      seed: seed + n,
      plan: { water: "none", density: "dense", light: "dark" },
    },
  });
  let best = { scene: make(0), room: -1 };
  for (let n = 0; n < 60 && best.room < SEATS.length; n++) {
    const scene = make(n);
    const { kind, plan } = scene.map;
    const map = generateMap(kind, seed + n, plan);
    const fire = map.features.find((f) => f.type === "campfire");
    const room = fire ? seatsAt(map, fire).length : 0;
    if (room > best.room) best = { scene, room };
  }
  last = { seed, scene: best.scene };
  return best.scene;
}

/** The fire everyone sits round, on a camp's map. */
export const campfireOf = (map: GameMap | null): Pt | undefined => {
  const f = map?.features.find((x) => x.type === "campfire");
  return f && { x: f.x, y: f.y };
};
