/**
 * What a place looks and feels like: light, air and colour, read from the
 * scene's own words, then shifted by how the story is going. Pure, so every
 * screen at the table shows the same place.
 */
import type { MapKind } from "@dnd/mapgen";

export type Weather = "snow" | "rain" | "ember" | "spore" | "mote" | "leaf";

export interface SceneTheme {
  name: string;
  /** The dark beyond the board. */
  sky: number;
  hemi: [sky: number, ground: number, intensity: number];
  key: [color: number, intensity: number];
  /** Torches, lanterns and the like. */
  flame: number;
  /** The light the party carries. */
  lantern: number;
  /** Multiplies the stone, dirt and boards underfoot. */
  floor: number;
  grass: number;
  leaf: number;
  water: number;
  /** Ripple light on the water. */
  shimmer: number;
  mist: number;
  weather: Weather;
  weatherColor: number;
  /** Things that glow by themselves: ice, fungus, crystal. */
  growth: "ice" | "fungus" | "crystal" | "bones" | "stones" | "grass";
  growthColor: number;
  /** For the frame, buttons and titles around the board. */
  accent: string;
}

const STONE: SceneTheme = {
  name: "stone",
  sky: 0x0d0a0c,
  hemi: [0xa9a4cc, 0x3a2412, 0.85],
  key: [0xb4bcff, 0.9],
  flame: 0xff8a3a,
  lantern: 0xffb468,
  floor: 0xfff2e2,
  grass: 0x3a4a22,
  leaf: 0x3f6a32,
  water: 0x1c4a5c,
  shimmer: 0x8fd8e8,
  mist: 0x2b2833,
  weather: "mote",
  weatherColor: 0xffd9a0,
  growth: "bones",
  growthColor: 0xcfc3a6,
  accent: "#e8b765",
};

const THEMES: Record<string, SceneTheme> = {
  stone: STONE,
  cave: {
    ...STONE,
    name: "cave",
    sky: 0x080b0f,
    hemi: [0x86a4c4, 0x2a1d12, 0.8],
    key: [0x9fc0ff, 0.8],
    floor: 0xe8dcd0,
    mist: 0x1d2833,
    growth: "stones",
    growthColor: 0x6a625c,
  },
  frost: {
    ...STONE,
    name: "frost",
    sky: 0x0b1622,
    hemi: [0xbfe0ff, 0x35506a, 1.15],
    key: [0xd4ecff, 1.5],
    flame: 0xffa552,
    lantern: 0xffc48a,
    floor: 0xcfe6ff,
    grass: 0x8299ad,
    leaf: 0x9fc3d2,
    water: 0x2f7ea6,
    shimmer: 0xe4f8ff,
    mist: 0x6f93b0,
    weather: "snow",
    weatherColor: 0xffffff,
    growth: "ice",
    growthColor: 0x8fdcff,
    accent: "#9fdcff",
  },
  drowned: {
    ...STONE,
    name: "drowned",
    sky: 0x04100f,
    hemi: [0x7fc8c0, 0x14302a, 0.95],
    key: [0x8ff0dc, 0.85],
    flame: 0xffa048,
    lantern: 0xffc07a,
    floor: 0xb4d4c6,
    water: 0x0f5a56,
    shimmer: 0x8dffe0,
    mist: 0x17413d,
    weather: "spore",
    weatherColor: 0x8dffd2,
    growth: "fungus",
    growthColor: 0x4dffb0,
    accent: "#7fe8c8",
  },
  crypt: {
    ...STONE,
    name: "crypt",
    sky: 0x0a0b12,
    hemi: [0x9aa6d8, 0x231a2a, 0.75],
    key: [0xa6b4ff, 0.95],
    floor: 0xd4d2ea,
    mist: 0x343a52,
    weather: "mote",
    weatherColor: 0xb8c8ff,
    growth: "bones",
    accent: "#b6bcf0",
  },
  forge: {
    ...STONE,
    name: "forge",
    sky: 0x140604,
    hemi: [0xff9a70, 0x3a0f06, 0.7],
    key: [0xffa070, 0.9],
    flame: 0xff6a1e,
    lantern: 0xff9a4a,
    floor: 0xffcbb0,
    water: 0xc23a08,
    shimmer: 0xffd070,
    mist: 0x4a1a10,
    weather: "ember",
    weatherColor: 0xff9a3a,
    growth: "crystal",
    growthColor: 0xff5a1e,
    accent: "#ff9a5a",
  },
  arcane: {
    ...STONE,
    name: "arcane",
    sky: 0x0c0818,
    hemi: [0xb49aff, 0x241640, 0.9],
    key: [0xc0a8ff, 1],
    floor: 0xdccfff,
    water: 0x3a2a9a,
    shimmer: 0xd0b0ff,
    mist: 0x3a2a66,
    weather: "spore",
    weatherColor: 0xc8a0ff,
    growth: "crystal",
    growthColor: 0xa070ff,
    accent: "#c9aaff",
  },
  hearth: {
    ...STONE,
    name: "hearth",
    sky: 0x120a06,
    hemi: [0xffd9b0, 0x4a2a14, 0.95],
    key: [0xffdcb0, 1.05],
    floor: 0xffe6c8,
    mist: 0x3a2618,
    accent: "#f0bd6a",
  },
  storm: {
    ...STONE,
    name: "storm",
    sky: 0x0a0d14,
    hemi: [0x9fb4d8, 0x3a2a1c, 0.9],
    key: [0xb8ccff, 1],
    mist: 0x2c3646,
    weather: "rain",
    weatherColor: 0xb4d0f0,
    accent: "#e6b96c",
  },
  swamp: {
    ...STONE,
    name: "swamp",
    sky: 0x0b1008,
    hemi: [0xb8cc98, 0x28301a, 0.95],
    key: [0xd8e8a8, 0.95],
    grass: 0x3a4a20,
    leaf: 0x4a5c2a,
    water: 0x2c4422,
    shimmer: 0xb8d880,
    mist: 0x44543a,
    weather: "spore",
    weatherColor: 0xd8f090,
    growth: "fungus",
    growthColor: 0xb0ff70,
    accent: "#bcd884",
  },
  wild: {
    ...STONE,
    name: "wild",
    sky: 0x0c140f,
    hemi: [0xd4e8ff, 0x3f4a22, 1],
    key: [0xffe6b8, 1.7],
    mist: 0x3c5048,
    weather: "leaf",
    weatherColor: 0xe0c060,
    growth: "grass",
    growthColor: 0x6f9440,
    accent: "#b9d987",
  },
  town: {
    ...STONE,
    name: "town",
    sky: 0x10131c,
    hemi: [0xc8d4f0, 0x4a3820, 1],
    key: [0xffdcb0, 1.5],
    mist: 0x3a4152,
    growth: "grass",
    growthColor: 0x7f8f4a,
    accent: "#f0c274",
  },
};

const WORDS: [string, RegExp][] = [
  ["frost", /\b(frost\w*|snow\w*|ice|icy|winter\w*|glaci\w+|frozen|blizzard)\b/i],
  ["forge", /\b(forge|lava|magma|furnace|volcan\w*|smithy|burning|inferno|hell\w*)\b/i],
  ["swamp", /\b(swamp|bog|marsh\w*|mire|fen)\b/i],
  ["drowned", /\b(flood\w*|drown\w*|sewers?|underwater|sunken|tide|cistern|waterlogged)\b/i],
  ["crypt", /\b(crypt|tomb\w*|graves?|graveyard|mausoleum|catacombs?|undead|barrow|ossuary)\b/i],
  [
    "arcane",
    /\b(arcane|wizard\w*|portal|runes?|sorcer\w*|laborator\w*|ritual|enchanted|copper door)\b/i,
  ],
  ["hearth", /\b(inn|tavern|taproom|house|home|kitchen|cottage|parlou?r|hall|shop|manor)\b/i],
];
/** Words that only make sense under a roof, or only under the sky. */
const FITS: Record<string, MapKind[]> = {
  hearth: ["dungeon"],
  swamp: ["wilderness", "town", "cave"],
};
const PLAIN: Record<MapKind, string> = {
  dungeon: "stone",
  cave: "cave",
  town: "town",
  wilderness: "wild",
};

export function themeFor(scene: {
  kind: MapKind;
  title?: string;
  description?: string;
  ambience?: string;
  /** The adventure's name: a tale of frost is cold in every wood and cave. */
  tale?: string;
}): SceneTheme {
  // The name of a place says more than a passing word about it
  for (const text of [
    scene.title,
    scene.description,
    ...(scene.kind === "dungeon" ? [] : [scene.tale]),
  ])
    for (const [name, re] of WORDS)
      if (text && re.test(text) && (FITS[name]?.includes(scene.kind) ?? true)) return THEMES[name]!;
  if (scene.ambience === "storm") return THEMES.storm!;
  return THEMES[PLAIN[scene.kind]]!;
}

export interface Feel {
  mood?: string;
  fighting: boolean;
  /** How worn down the party is: 0 fresh, 1 all but dead. */
  hurt: number;
  /** How far the tale has come, 0 to 1. */
  progress: number;
  won?: boolean;
}
/** How the moment bends the place's light. All are multipliers except `tint`. */
export interface Grade {
  hemi: number;
  key: number;
  flame: number;
  /** Colour the sky light leans to, and how far. */
  tint: number;
  lean: number;
  mist: number;
  /** For the frame around the screen. */
  edge: string;
}

const CALM: Grade = {
  hemi: 1,
  key: 1,
  flame: 1,
  tint: 0xffffff,
  lean: 0,
  mist: 1,
  edge: "rgba(5, 3, 2, 0.72)",
};
const MOODS: Record<string, Partial<Grade>> = {
  /** The night before: moonlight, and one good fire. */
  camp: { hemi: 0.5, key: 0.32, flame: 1.9, tint: 0x86a0e0, lean: 0.42, mist: 0.9 },
  tense: { hemi: 0.88, key: 0.95, mist: 1.15 },
  eerie: { hemi: 0.78, key: 0.85, flame: 0.85, tint: 0x7fd8b8, lean: 0.25, mist: 1.4 },
  sombre: { hemi: 0.78, key: 0.8, flame: 0.8, tint: 0x8fa0d8, lean: 0.3, mist: 1.2 },
  triumphant: { hemi: 1.15, key: 1.3, flame: 1.25, tint: 0xffd890, lean: 0.35, mist: 0.6 },
  playful: { hemi: 1.1, key: 1.1, flame: 1.1, tint: 0xffe8b0, lean: 0.15, mist: 0.8 },
};

export function gradeFor(f: Feel, outdoors: boolean): Grade {
  const g: Grade = { ...CALM, ...(MOODS[f.mood ?? ""] ?? {}) };
  if (f.fighting) {
    Object.assign(g, {
      hemi: 0.8,
      key: 1.05,
      flame: 1.3,
      tint: 0xff7a58,
      lean: 0.22 + 0.2 * f.hurt,
      mist: 1.1,
    });
    const a = 0.45 + 0.4 * f.hurt;
    g.edge = `rgba(${Math.round(60 + 70 * f.hurt)}, 8, 4, ${a.toFixed(2)})`;
  } else if (f.won) {
    g.edge = "rgba(60, 38, 8, 0.5)";
  }
  // The day runs on as the tale does: late sun, dusk, then a moonlit night.
  // Below ground, the further in, the more the torches matter.
  const late = Math.max(0, Math.min(1, f.progress));
  if (outdoors) {
    g.key *= 1 - 0.35 * late;
    g.hemi *= 1 - 0.25 * late;
    if (!f.fighting && g.lean < 0.4) {
      g.tint = late < 0.5 ? 0xffb878 : 0x7f9cff;
      g.lean = late < 0.5 ? late * 0.7 : late * 0.45;
    }
  } else g.hemi *= 1 - 0.18 * late;
  return g;
}
