/**
 * Scene plans: what a place in the story is like, in terms the map
 * generator understands. A plan comes from an adventure book's outline, from
 * the Dungeon Master, or is read from the scene's own words by
 * `planScene`. Every field is optional; an empty plan gives the classic maps.
 */

export const FEATURE_TYPES = [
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
] as const;
export type FeatureType = (typeof FEATURE_TYPES)[number];

export type PlanKind = "dungeon" | "cave" | "town" | "wilderness";

export interface MapPlan {
  /** How much ground the place covers. */
  size?: "small" | "medium" | "large";
  /** Pools, streams, flooding. */
  water?: "none" | "some" | "lots";
  /** Trees in the wild, houses in town, clutter indoors. */
  density?: "sparse" | "normal" | "dense";
  /** How well lit it is. */
  light?: "dark" | "dim" | "bright";
  /** Things that must be there. */
  features?: FeatureType[];
}

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;

/** Anything from storage or a model, made safe: unknown values are dropped. */
export function normalizePlan(raw: unknown): MapPlan {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: MapPlan = {};
  const size = pick(r.size, ["small", "medium", "large"] as const);
  const water = pick(r.water, ["none", "some", "lots"] as const);
  const density = pick(r.density, ["sparse", "normal", "dense"] as const);
  const light = pick(r.light, ["dark", "dim", "bright"] as const);
  if (size) out.size = size;
  if (water) out.water = water;
  if (density) out.density = density;
  if (light) out.light = light;
  if (Array.isArray(r.features)) {
    const f = [
      ...new Set(r.features.map((x) => pick(x, FEATURE_TYPES)).filter(Boolean)),
    ] as FeatureType[];
    if (f.length) out.features = f.slice(0, 8);
  }
  return out;
}

export function isEmptyPlan(p: MapPlan | undefined): boolean {
  return !p || Object.keys(p).length === 0;
}

const KIND_WORDS: Record<PlanKind, RegExp> = {
  cave: /\b(cave|caves|cavern|caverns|grotto|mine|mines|tunnel|tunnels|burrow|lair|underdark|chasm|sinkhole)\b/g,
  dungeon:
    /\b(dungeon|crypt|crypts|tomb|tombs|catacomb|catacombs|vault|cellar|cellars|basement|temple|shrine|chapel|sanctum|tower|keep|castle|fortress|manor|mansion|hall|halls|chamber|chambers|corridor|corridors|room|rooms|prison|cell|cells|sewer|sewers|ruin|ruins|library|attic|house|inn|tavern|stairs)\b/g,
  town: /\b(town|towns|village|villages|city|street|streets|market|marketplace|square|plaza|docks|harbou?r|alley|alleys|hamlet|settlement|bazaar|gate|gates)\b/g,
  wilderness:
    /\b(forest|forests|wood|woods|woodland|road|roads|trail|path|clearing|meadow|field|fields|hill|hills|mountain|mountains|pass|river|riverbank|lake|swamp|marsh|bog|camp|campsite|glade|grove|valley|plain|plains|moor|coast|beach|shore|wilds|wilderness|tundra|glacier|snowfield)\b/g,
};

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

/** Reads a scene's words for the kind of place and what is in it. */
export function planScene(text: string): { kind: PlanKind | "none"; plan: MapPlan } {
  const t = text.toLowerCase();
  const scores = (Object.keys(KIND_WORDS) as PlanKind[]).map(
    (k) => [k, count(t, KIND_WORDS[k])] as const,
  );
  // Indoors words are common ("room", "hall"), so a single specific word elsewhere wins ties.
  const weight: Record<PlanKind, number> = { cave: 1.6, town: 1.3, wilderness: 1.2, dungeon: 1 };
  const best = [...scores].sort((a, b) => b[1] * weight[b[0]] - a[1] * weight[a[0]])[0]!;
  const kind: PlanKind | "none" = best[1] > 0 ? best[0] : "none";

  const plan: MapPlan = {};
  if (
    /\b(vast|huge|enormous|sprawling|great hall|labyrinth|maze|many rooms|warren|complex)\b/.test(t)
  )
    plan.size = "large";
  else if (/\b(small|tiny|cramped|narrow|single room|little|cosy|cozy|closet|hut|shack)\b/.test(t))
    plan.size = "small";
  const wet = count(
    t,
    /\b(water|flooded|flood|pool|pools|lake|river|stream|streams|pond|ponds|swamp|marsh|bog|underground river|sewer|sewers|well|spring|waterfall|bridge|shore|beach|coast|docks|harbou?r)\b/g,
  );
  if (/\b(flooded|swamp|marsh|bog|lake|underground river|sewer|sewers)\b/.test(t) || wet >= 3)
    plan.water = "lots";
  else if (wet > 0) plan.water = "some";
  else if (/\b(dry|desert|dust|dusty|arid)\b/.test(t)) plan.water = "none";
  if (/\b(dense|thick|overgrown|tangled|deep woods|jungle|crowded|cluttered)\b/.test(t))
    plan.density = "dense";
  else if (/\b(open|bare|empty|sparse|barren|clearing|plain|plains)\b/.test(t))
    plan.density = "sparse";
  if (/\b(pitch|pitch-black|darkness|unlit|lightless|shadowy|gloom|gloomy|blind)\b/.test(t))
    plan.light = "dark";
  else if (/\b(sunlit|sunny|bright|daylight|noon|midday|brightly|lantern-lit|well-lit)\b/.test(t))
    plan.light = "bright";
  else if (/\b(dim|dusk|twilight|candle|candles|candlelit|torchlit|moonlit|night)\b/.test(t))
    plan.light = "dim";

  const features: FeatureType[] = [];
  const has = (re: RegExp, f: FeatureType) => re.test(t) && features.push(f);
  has(/\b(altar|altars|shrine|sacrifice|ritual)\b/, "altar");
  has(/\b(chest|chests|treasure|hoard|coffer|strongbox)\b/, "chest");
  has(/\b(pillar|pillars|column|columns|colonnade)\b/, "pillar");
  has(/\b(statue|statues|idol|idols|gargoyle|gargoyles)\b/, "statue");
  has(/\bwell\b(?!-)/, "well");
  has(/\b(campfire|camp fire|bonfire|fire pit|firepit|camp)\b/, "campfire");
  has(/\b(barrel|barrels|cask|casks|keg|kegs|brewery|storeroom)\b/, "barrel");
  has(/\b(table|tables|feast|banquet|dining|tavern|inn|kitchen)\b/, "table");
  has(/\b(book|books|bookshelf|bookshelves|library|scroll|scrolls|study)\b/, "bookshelf");
  has(/\b(bed|beds|bedroom|bedchamber|barracks|dormitory|sleeping)\b/, "bed");
  has(/\b(crate|crates|warehouse|cargo|supplies|storeroom|docks)\b/, "crates");
  has(/\b(throne|throne room|king|queen|lord's seat|chieftain)\b/, "throne");
  if (features.length) plan.features = features.slice(0, 6);
  return { kind, plan };
}

/** A stable seed from text, so a place in a book looks the same each time the party returns. */
export function seedFrom(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2 ** 31;
}
