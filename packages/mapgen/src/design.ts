import { seededRng } from "@dnd/rules-engine";
import {
  T,
  largestRegion,
  isPassable,
  tileAt,
  visibleFrom,
  type GameMap,
  type MapKind,
  type Pt,
} from "./index.js";

const cues = {
  nave: /\b(chapel|cathedral|abbey|monastery|shrine|temple|sanctuary|nave|altar)\b/i,
  archive: /\b(books?|bookshel\w+|library|archives?|study|scriptorium)\b/i,
  inn: /\b(inn|pub|tavern|alehouse|taproom|banquet|tables?)\b/i,
  hatch: /\b(trapdoors?|hatch)\b/i,
  mill: /\b(watermill|mill|millwheel|waterwheel)\b/i,
  crypt: /\b(tomb\w*|crypt\w*|cemetery|graves?|sarcophag\w*|mausoleum)\b/i,
  ice: /\b(ice|icy|frost\w*|snow\w*|glacier|frozen|tundra|winter)\b/i,
  sand: /\b(desert|sand\w*|dunes?|oasis|arid|pyramid)\b/i,
  ruin: /\b(ruin\w*|collapsed|broken|shattered)\b/i,
  water:
    /\b(rivers?|lakes?|flood\w*|waterfall|canal|stream|dock\w*|harbo[u]?r|pond|bridge|moat|shore|bay)\b/i,
  fire: /\b(camp|campfire|campsite|encampment|bonfire|hearth|firepit|fireplace)\b/i,
  crystal: /\b(crystal\w*|amethyst|arcane|gem\w*|mana)\b/i,
  market: /\b(markets?|marketplace|bazaar|stalls?|merchant\w*)\b/i,
  prison: /\b(cells?|prison|jail|cages?)\b/i,
  bell: /\bbells?\b/i,
  chest: /\b(chests?|coffer|vault|treasure)\b/i,
  bridge: /\b(bridge|crossing|causeway)\b/i,
  trees: /\b(pines?|trees?|fir|woods?|forest|grove)\b/i,
};
function classify(text: string): MapKind | undefined {
  if (/\b(caves?|cavern\w*|grotto|mines?|mineshaft|underdark)\b/i.test(text)) return "cave";
  if (
    /\b(castle|keep|fortress|dungeon|tower|cellar|hall|palace|undercroft)\b/i.test(text) ||
    [cues.nave, cues.archive, cues.inn, cues.mill, cues.crypt, cues.prison].some((re) =>
      re.test(text),
    )
  )
    return "dungeon";
  if (
    /\b(town\w*|village|city|hamlet|plaza|district|street\w*|docks?|port|square)\b/i.test(text) ||
    cues.market.test(text)
  )
    return "town";
  if (
    /\b(road|path|mountain\w*|lake|river|swamp|marsh|valley|hill\w*|trail|coast|wilderness|clearing|camp|island)\b/i.test(
      text,
    ) ||
    cues.trees.test(text) ||
    cues.sand.test(text) ||
    cues.ice.test(text)
  )
    return "wilderness";
}
export function planScene(title: string, description: string, hint?: string) {
  const text = (title + " " + description).replace(
    /\b(?:no|without|hidden|secret|concealed)\s+(?:a |an |the )?\w+/gi,
    "",
  );
  const kind: MapKind =
    hint === "dungeon" || hint === "cave" || hint === "wilderness" || hint === "town"
      ? hint
      : (classify(title) ?? classify(text) ?? "dungeon");
  return {
    kind,
    tags: Object.entries(cues)
      .filter(([, re]) => re.test(text))
      .map(([k]) => k),
  };
}
export function sceneSeed(book: string, chapter: number, title: string) {
  let hash = 2166136261;
  for (const c of JSON.stringify([book, chapter, title]))
    hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export type Prop =
  | "hatch"
  | "shelf"
  | "table"
  | "tomb"
  | "brazier"
  | "stall"
  | "wheel"
  | "cage"
  | "crystal"
  | "bell"
  | "banner"
  | "bridge"
  | "pine"
  | "rug";
export function furnish(m: GameMap, tags: string[]) {
  const rand = seededRng(m.seed ^ 0x9f37);
  const has = (s: string) => tags.includes(s);
  const inHall = m.kind === "dungeon";
  m.tags = tags;
  const set = (x: number, y: number, t: number) => {
    m.tiles[y * m.width + x] = t as (typeof m.tiles)[number];
  };
  // Open an entrance hall linked to the original BSP network. Keep the authored aisle clear.
  if (inHall) {
    const old = m.start[0]!;
    const w = has("archive") ? 13 : has("nave") ? 11 : 10;
    const h = has("nave") ? 13 : has("inn") ? 8 : 10;
    const x = Math.max(1, Math.min(old.x - 2, m.width - w - 1)),
      y = Math.max(1, Math.min(old.y - 2, m.height - h - 1));
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, T.floor);
    const mid = x + Math.floor(w / 2);
    m.start = Array.from({ length: 15 }, (_, n) => ({
      x: mid + [0, -1, 1, -2, 2][n % 5]!,
      y: y + h - 4 + Math.floor(n / 5),
    }));
    m.features = m.features.filter((f) => f.x < x || f.y < y || f.x >= x + w || f.y >= y + h);
    m.rooms.unshift({ x, y, w, h });
    set(mid, y + h - 1, T.stairs);
    for (const side of [-1, 1]) {
      const xx = mid + side * 3;
      for (let j = y + 1; j < y + h - 1; j += 3) {
        if (has("mill") && side === 1 && j === y + 4)
          m.features.push({ x: xx, y: j, type: "wheel" });
        else if (has("archive")) m.features.push({ x: xx, y: j, type: "shelf" });
        else if (has("inn")) m.features.push({ x: xx, y: j, type: "table" });
        else if (has("crypt")) m.features.push({ x: xx, y: j, type: "tomb" });
        else m.features.push({ x: xx, y: j, type: "pillar" });
      }
      m.features.push({ x: mid + side * 2, y: y + h - 1, type: "brazier" });
    }
    if (has("nave")) {
      m.features.push({ x: mid, y: y + 2, type: "altar" });
      for (let j = y + 3; j < y + h - 4; j++) m.features.push({ type: "rug", x: mid, y: j });
    }
  } else {
    // Prefer a visible, connected arrival rather than the edge of the world.
    const region = largestRegion(m.tiles);
    const inRegion = (p: Pt) => region.has(p.y * m.width + p.x);
    const edge = [...region].map((i) => ({ x: i % m.width, y: Math.floor(i / m.width) }));
    const p = m.start.find(inRegion) ?? edge.sort((a, b) => a.x - b.x)[0]!;
    const center =
      visibleFrom(m, p, 9)
        .filter(inRegion)
        .sort((a, b) => b.x - a.x)[0] ?? p;
    const score = (q: Pt) => Math.hypot(q.x - center.x, (q.y - center.y) * 1.45);
    m.start = edge.sort((a, b) => score(a) - score(b)).slice(0, 15);
    m.foes = edge.slice(-12).reverse();
  }
  const origin = m.start[0]!;
  if (has("hatch") && inHall) m.features.push({ x: origin.x, y: origin.y - 2, type: "hatch" });
  const starts = new Set(m.start.map((p) => p.y * m.width + p.x));
  m.features = m.features.filter((p) => !starts.has(p.y * m.width + p.x));
  const key = (p: Pt) => p.y * m.width + p.x;
  const reserved = new Set([...m.start, ...m.foes, ...m.features].map(key));
  const cells = visibleFrom(m, origin, 8).filter(
    (p) =>
      isPassable(tileAt(m, p.x, p.y)) &&
      !reserved.has(key(p)) &&
      Math.hypot(p.x - origin.x, p.y - origin.y) > 2,
  );
  const options = cells
    .map((p) => ({
      p,
      score:
        Math.abs(Math.hypot(p.x - origin.x, p.y - origin.y) - 4) +
        rand() * 2 +
        (p.y > origin.y ? 1 : 0),
    }))
    .sort((a, b) => a.score - b.score);
  if (has("water") || has("bridge")) {
    const x = origin.x + (inHall ? 4 : 3);
    for (let y = Math.max(1, origin.y - 10); y < Math.min(m.height - 1, origin.y + 10); y++) {
      const tile = tileAt(m, x, y);
      if (
        (isPassable(tile) || tile === T.tree || tile === T.deep) &&
        !reserved.has(y * m.width + x)
      ) {
        if (Math.abs(y - origin.y) <= 1) {
          set(x, y, T.road);
          m.features.push({ x, y, type: "bridge" });
          reserved.add(y * m.width + x);
        } else set(x, y, T.water);
      }
    }
  }
  const place = (type: Prop | GameMap["features"][number]["type"], count = 1) => {
    for (let i = 0; i < count; i++) {
      const candidate = options.find(
        ({ p }) => !reserved.has(key(p)) && tileAt(m, p.x, p.y) !== T.water,
      );
      if (!candidate) return;
      const p = candidate.p;
      m.features.push({ ...p, type });
      reserved.add(key(p));
    }
  };
  for (const [cue, type, n] of [
    ["bell", "bell", 1],
    ["crystal", "crystal", 3],
    ["market", "stall", 3],
    ["fire", "campfire", 1],
    ["prison", "cage", 2],
    ["chest", "chest", 1],
    ["ruin", "pillar", 2],
    ["trees", "pine", 2],
  ] as const)
    if (has(cue)) place(type, n);
  if (!inHall) {
    if (has("mill")) place("wheel");
    if (has("hatch")) place("hatch");
    if (has("nave")) place("altar");
    if (has("archive")) place("shelf", 2);
    if (has("crypt")) place("tomb", 2);
    if (has("inn")) place("table", 2);
  }
  if (inHall) {
    if (!has("mill") && !has("inn") && !has("crypt")) place("banner", 2);
    place("barrel", has("mill") ? 4 : 2);
  }
  if (m.kind === "cave") place("crystal", 3);
  // A strip of shallow water can increase movement cost but never cuts a route.
  return m;
}
