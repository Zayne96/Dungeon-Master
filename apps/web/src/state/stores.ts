import type { Character } from "@dnd/rules-engine";
import { defaultRuleset, type ContentPack } from "@dnd/content";
import { createPersistedStore } from "./persist";

export const characterStore = createPersistedStore<Character[]>("dd.characters.v1", []);
export const packStore = createPersistedStore<ContentPack[]>("dd.packs.v1", []);
export const settingsStore = createPersistedStore("dd.settings.v1", {
  reducedMotion: false,
  textScale: 1,
  /** Game server origin, e.g. http://192.168.1.20:8787. Empty: use this page's origin if it is one. */
  serverUrl: "",
  /** Read the Dungeon Master's narration aloud. */
  narrate: true,
  /** Preferred speech-synthesis voice name. */
  voice: "",
  /** Use the game server's storyteller voice when it has one. */
  serverVoice: true,
  /** Kokoro storyteller voice (the free natural voice Lux Reader uses). */
  storyVoice: "bm_george",
  /** Run Kokoro on this device when no server speaks for the table (downloads once). */
  naturalVoice: true,
  /** Use the browser's own (robotic) voice when Kokoro can't speak. */
  builtInVoice: false,
  /** Show the sentence being read aloud as a caption. */
  captions: true,
  /** Play scene ambience (on the TV, and on single-device tables). */
  ambience: true,
  ambienceVolume: 0.45,
  /** Throw physically simulated 3D dice for rolls. */
  dice3d: true,
  /** How fast pieces, dice and words play out. */
  gameSpeed: "normal" as GameSpeed,
  /** Knocks and blows on the board. */
  boardSounds: true,
});

export type GameSpeed = "relaxed" | "normal" | "quick" | "instant";
export const SPEEDS: Record<GameSpeed, { label: string; rate: number }> = {
  relaxed: { label: "Relaxed", rate: 0.65 },
  normal: { label: "Normal", rate: 1 },
  quick: { label: "Quick", rate: 1.8 },
  instant: { label: "Instant", rate: 20 },
};
/** Animation speed as a multiplier: divide waits by it, multiply time by it. */
export const pace = () => (SPEEDS[settingsStore.get().gameSpeed] ?? SPEEDS.normal).rate;

/**
 * A Claude API key, for tables this device runs. It stays in this browser and
 * is only ever sent to Anthropic; phones at the table never see it.
 */
export const claudeKeyStore = createPersistedStore("dd.claude.v1", { key: "" });

/*
 * The list of tables is here, not in tables.ts, because that file loads with
 * the screens that use it. A store that first appears after `hydrateStores` has
 * run would start empty and save over the games already on this device.
 */
export interface TableMeta {
  id: string;
  name: string;
  createdAt: string;
  mode: "local" | "host" | "remote";
  heroIds: string[];
  /** Remote tables: server origin (or PEER for a host device) and room code. */
  server?: string;
  remoteId?: string;
  code?: string;
  /** The adventure book being played, if any. */
  bookId?: string;
  /** Phone as a controller: just your hero, the latest line and your actions. */
  controller?: boolean;
}

export const tableStore = createPersistedStore<TableMeta[]>("dd.tables.v1", []);

/**
 * One rule set for the whole app. A table's client belongs to its rule set, so
 * a second copy would close the table's host and open another in its place.
 */
let built: { packs: ContentPack[]; rules: ReturnType<typeof defaultRuleset> } | null = null;
export function rulesFor(packs: ContentPack[]) {
  if (built?.packs !== packs) built = { packs, rules: defaultRuleset(packs) };
  return built.rules;
}

export function useRuleset() {
  return rulesFor(packStore.use());
}

export function saveCharacter(c: Character) {
  characterStore.set((all) => {
    const i = all.findIndex((x) => x.id === c.id);
    if (i === -1) return [...all, c];
    const copy = [...all];
    copy[i] = c;
    return copy;
  });
}

export function deleteCharacter(id: string) {
  characterStore.set((all) => all.filter((c) => c.id !== id));
}

export function newId(prefix = "pc") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
