/**
 * What the story puts on the 3D board, whichever screen shows it: the pieces
 * and people, the light and the weather, and the blows as they fall.
 */
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { type GameMap, type Pt } from "@dnd/mapgen";
import type { CampaignState, Character, ScenePoint } from "@dnd/rules-engine";
import { settingsStore, SPEEDS } from "../../state/stores";
import type { BoardEngine, MarkSpec, MiniSpec } from "./engine";
import { folkModel, foeModel, heroModel, spellColor } from "./logic";
import { gradeFor, themeFor, type SceneTheme } from "./theme";

const BIG = /ogre|troll|owlbear|giant|bear|dragon|sentinel|elemental|wolf/;

export function useTheme(
  map: GameMap | null,
  scene: CampaignState["scene"],
  tale: string,
): SceneTheme {
  return useMemo(
    () =>
      themeFor({
        kind: map?.kind ?? "dungeon",
        ...(scene?.title ? { title: scene.title } : {}),
        ...(scene?.description ? { description: scene.description } : {}),
        ...(scene?.ambience ? { ambience: scene.ambience } : {}),
        tale,
      }),
    [tale, map, scene?.title, scene?.description, scene?.ambience],
  );
}

/** How the moment feels, from how the party is doing and how far they have come. */
export function useGrade(s: CampaignState, map: GameMap | null, mood?: string) {
  const fighting = Boolean(s.combat);
  const party = Object.values(s.party);
  const left = party.reduce((n, p) => n + Math.max(0, p.hp.current), 0);
  const all = party.reduce((n, p) => n + p.hp.max, 0);
  const hurt = all ? 1 - left / all : 0;
  const progress = Math.min(1, (s.journal.length + s.chapter * 3) / 14);
  const outdoors = map?.kind === "town" || map?.kind === "wilderness";
  return useMemo(
    () =>
      gradeFor(
        { ...(mood ? { mood } : {}), fighting, hurt, progress, won: mood === "triumphant" },
        outdoors,
      ),
    [mood, fighting, hurt, progress, outdoors],
  );
}

/** Reads a line of the story as a blow struck, if it is one. */
export function readBlow(
  line: { kind: string; speaker: string; text: string },
  who: { id: string; name: string }[],
): { from: string; to: string; spell?: string } | null {
  const named = (n: string) => who.find((c) => c.name === n)?.id;
  if (line.kind === "roll") {
    const m = /^Attack: (.+?) vs (.+?): /.exec(line.text);
    const from = m && named(line.speaker);
    const to = m && named(m[2]!);
    return from && to ? { from, to, spell: m[1]! } : null;
  }
  if (line.kind !== "narration") return null;
  const cast =
    /^(.+?) casts (.+?)\. (.+?) (?:takes|resists|is) /.exec(line.text) ??
    /^(.+?)'s (.+?) strikes (.+?) without fail/.exec(line.text);
  const from = cast && named(cast[1]!);
  const to = cast && named(cast[3]!);
  return from && to && from !== to ? { from, to, spell: cast[2]! } : null;
}

export function useStage({
  engine,
  loading,
  state: s,
  heroes,
  pos,
  visible,
  explored,
  mood,
  map,
  sounds,
  active,
  target = null,
}: {
  engine: RefObject<BoardEngine | null>;
  loading: boolean;
  state: CampaignState;
  heroes: Character[];
  pos: Record<string, Pt>;
  visible: Set<string>;
  explored: Set<string>;
  mood?: string | undefined;
  map: GameMap;
  /** Whether this screen should make the noises. */
  sounds: boolean;
  active: string | null;
  target?: string | null;
}) {
  const settings = settingsStore.use();
  const turnId = s.combat ? (s.combat.order[s.combat.turn]?.id ?? null) : null;

  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    e.speed = SPEEDS[settings.gameSpeed]?.rate ?? 1;
    e.volume = sounds && settings.boardSounds ? Math.max(0.3, settings.ambienceVolume) : 0;
  }, [engine, settings, sounds, loading]);

  const grade = useGrade(s, map, mood);
  useEffect(() => engine.current?.setGrade(grade), [engine, grade, loading]);
  useEffect(() => {
    engine.current?.setLook({ explored, visible });
  }, [engine, explored, visible, loading]);

  // Pieces: heroes, foes, and the people of the scene
  useEffect(() => {
    const e = engine.current;
    if (!e || loading) return;
    e.setCombat(Boolean(s.combat));
    const specs: MiniSpec[] = Object.entries(pos).map(([id, p]) => {
      const c = s.party[id] ?? s.monsters[id]!;
      const hero = Boolean(s.party[id]);
      const h = heroes.find((x) => x.id === id);
      const kind = c.monsterId ?? c.name.toLowerCase();
      const foe = foeModel(kind);
      return {
        id,
        name: c.name,
        model: hero ? heroModel(h?.classId ?? "fighter") : foe.model,
        ...(hero || !foe.tint ? {} : { tint: foe.tint }),
        ...(!hero && BIG.test(kind) ? { scale: /dragon|giant/.test(kind) ? 1.6 : 1.3 } : {}),
        hero,
        hp: c.hp.current,
        maxHp: c.hp.max,
        at: p,
        shown: hero || visible.has(`${p.x},${p.y}`),
      };
    });
    const marks: MarkSpec[] = [];
    for (const p of placed(s.scene?.points)) {
      const at = { x: p.x, y: p.y };
      if (!explored.has(`${p.x},${p.y}`)) continue;
      if (p.kind === "person")
        specs.push({
          id: p.id,
          name: p.label,
          ...folkModel(p.label),
          hero: false,
          townsfolk: true,
          hp: 1,
          maxHp: 1,
          at,
          shown: true,
        });
      else
        marks.push({
          id: p.id,
          kind: p.kind,
          label: p.label,
          at,
          done: Boolean(s.scene?.visited?.includes(p.id)),
        });
    }
    void e.setMinis(specs);
    e.setMarks(s.combat ? [] : marks);
  }, [engine, pos, s.party, s.monsters, s.combat, s.scene, heroes, visible, explored, loading]);

  useEffect(() => {
    engine.current?.setRings(turnId, active, target);
  }, [engine, turnId, active, target, loading]);

  // Blows, in the order they were struck. Whatever happened before this screen opened is history.
  const told = useRef<string | null>(null);
  const last = s.story.at(-1)?.id ?? null;
  useEffect(() => {
    const e = engine.current;
    if (!e || loading) return;
    const from = s.story.findIndex((x) => x.id === told.current);
    const fresh = told.current && from >= 0 ? s.story.slice(from + 1) : [];
    told.current = last;
    const all = [...Object.values(s.party), ...Object.values(s.monsters)];
    for (const line of fresh.slice(-6)) {
      const blow = readBlow(line, all);
      if (blow) e.attack(blow.from, blow.to, spellColor(blow.spell));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last, loading]);

  const fought = useRef(false);
  useEffect(() => {
    if (fought.current && !s.combat && Object.values(s.party).some((p) => p.hp.current > 0))
      engine.current?.cheer();
    fought.current = Boolean(s.combat);
  }, [engine, s.combat, s.party]);
}

export const placed = (points: ScenePoint[] | undefined) =>
  (points ?? []).filter((p): p is ScenePoint & Pt => p.x !== undefined && p.y !== undefined);
