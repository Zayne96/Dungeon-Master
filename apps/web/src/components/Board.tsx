import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  findPath,
  isDifficult,
  isPassable,
  tileAt,
  visibleFrom,
  type GameMap,
  type Pt,
} from "@dnd/mapgen";
import type { CampaignState, Character } from "@dnd/rules-engine";
import { Token } from "./Sigil";
import { drawBoard, drawLightAndFog } from "./board-draw";
import { initialsOf } from "../screens/Creator";
import { defaultToken } from "../screens/creator-logic";

/** Where everyone stands: saved positions, else the map's entry and lair spots. */
export function boardPositions(m: GameMap, s: CampaignState): Record<string, Pt> {
  const out: Record<string, Pt> = {};
  const taken = new Set<string>();
  const place = (id: string, spots: Pt[]) => {
    const saved = s.positions[id];
    const p = saved ?? spots.find((q) => !taken.has(`${q.x},${q.y}`)) ?? spots[0] ?? { x: 0, y: 0 };
    out[id] = p;
    taken.add(`${p.x},${p.y}`);
  };
  for (const id of Object.keys(s.party)) if (s.positions[id]) place(id, []);
  for (const id of Object.keys(s.party)) if (!s.positions[id]) place(id, m.start);
  // Foes without a saved spot appear where the party can see them, a few
  // strides away, so a fight never starts against something off the board.
  const heroSpots = Object.keys(s.party)
    .map((id) => out[id]!)
    .filter(Boolean);
  const near: Pt[] = [];
  if (heroSpots.length) {
    const seen = new Map<string, Pt>();
    for (const h of heroSpots)
      for (const c of visibleFrom(m, h, SIGHT[m.kind])) seen.set(`${c.x},${c.y}`, c);
    const d = (c: Pt) => Math.min(...heroSpots.map((h) => Math.hypot(h.x - c.x, h.y - c.y)));
    near.push(
      ...[...seen.values()]
        .filter((c) => isPassable(tileAt(m, c.x, c.y)) && d(c) >= 3 && d(c) <= 6)
        .sort((a, b) => Math.abs(d(a) - 4.5) - Math.abs(d(b) - 4.5) || a.y - b.y || a.x - b.x),
    );
  }
  for (const id of Object.keys(s.monsters)) place(id, [...near, ...m.foes]);
  return out;
}

export const SIGHT = { dungeon: 9, cave: 8, town: 16, wilderness: 16 } as const;

export function visibleSet(m: GameMap, s: CampaignState, pos: Record<string, Pt>): Set<string> {
  const vis = new Set<string>();
  for (const id of Object.keys(s.party)) {
    const p = pos[id];
    if (!p) continue;
    for (const c of visibleFrom(m, p, SIGHT[m.kind])) vis.add(`${c.x},${c.y}`);
  }
  return vis;
}

export function Board({
  map,
  state,
  heroes,
  movable,
  stepsFor,
  onMove,
  compact = false,
}: {
  map: GameMap;
  state: CampaignState;
  heroes: Character[];
  /** Hero ids this device may move. */
  movable: string[];
  /** Max cells a hero may move now (Infinity out of combat). */
  stepsFor: (id: string) => number;
  onMove: (id: string, to: Pt, revealed: [number, number][]) => void;
  compact?: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const fog = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(800);
  // Big enough to read and tap; the board scrolls when it is wider than the view.
  const cell = Math.max(compact ? 14 : 30, Math.floor(width / map.width));
  const pos = useMemo(() => boardPositions(map, state), [map, state]);
  const visible = useMemo(() => visibleSet(map, state, pos), [map, state, pos]);
  const explored = useMemo(
    () => new Set([...Object.keys(state.fog), ...visible]),
    [state.fog, visible],
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  const active =
    selected && movable.includes(selected)
      ? selected
      : (movable.find((id) => state.party[id]) ?? null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const dpr = window.devicePixelRatio || 1;
    for (const c of [base.current, fog.current]) {
      if (!c) continue;
      c.width = map.width * cell * dpr;
      c.height = map.height * cell * dpr;
      c.style.width = `${map.width * cell}px`;
      c.style.height = `${map.height * cell}px`;
    }
    const ctx = base.current?.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBoard(ctx, map, cell);
    }
  }, [map, cell]);

  useEffect(() => {
    const ctx = fog.current?.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, map.width * cell, map.height * cell);
    drawLightAndFog(ctx, map, cell, visible, explored);
  }, [map, cell, visible, explored]);

  const firstHero = Object.keys(state.party)
    .map((id) => pos[id])
    .find(Boolean);
  useEffect(() => {
    const el = wrap.current;
    if (!el || !firstHero) return;
    el.scrollTo({
      left: firstHero.x * cell - el.clientWidth / 2,
      top: firstHero.y * cell - el.clientHeight / 2,
      behavior: "smooth",
    });
    // Re-centre when the map or zoom changes, not on every step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, cell]);

  const occupied = (p: Pt) => Object.values(pos).some((q) => q.x === p.x && q.y === p.y);
  const pathTo = (to: Pt) => {
    if (!active) return null;
    const from = pos[active];
    if (!from) return null;
    const path = findPath(map, from, to, occupied);
    if (!path || occupied(to)) return null;
    // Difficult terrain costs double.
    let cost = 0;
    for (const p of path.slice(1)) cost += isDifficult(tileAt(map, p.x, p.y)) ? 2 : 1;
    return cost <= stepsFor(active) ? path : null;
  };
  const preview = hover ? pathTo(hover) : null;

  const cellFromEvent = (e: React.MouseEvent): Pt => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return {
      x: Math.floor((e.clientX - r.left) / cell),
      y: Math.floor((e.clientY - r.top) / cell),
    };
  };

  return (
    <div ref={wrap} className={`board ${compact ? "compact" : ""}`}>
      <div
        className="board-surface"
        style={{ width: map.width * cell, height: map.height * cell }}
        onMouseMove={(e) => setHover(cellFromEvent(e))}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          const to = cellFromEvent(e);
          const path = pathTo(to);
          if (!active || !path) return;
          const known = new Set(Object.keys(state.fog));
          const revealed = visibleFrom(map, to, SIGHT[map.kind])
            .filter((c) => !known.has(`${c.x},${c.y}`))
            .map((c) => [c.x, c.y] as [number, number]);
          onMove(active, to, revealed);
        }}
        role="application"
        aria-label="Battle map. Select your hero, then click a square to move."
      >
        <canvas ref={base} className="board-layer" />
        <canvas ref={fog} className="board-layer" />
        {preview && (
          <svg
            className="board-layer"
            width={map.width * cell}
            height={map.height * cell}
            style={{ pointerEvents: "none" }}
          >
            <polyline
              points={preview.map((p) => `${(p.x + 0.5) * cell},${(p.y + 0.5) * cell}`).join(" ")}
              fill="none"
              stroke="#f0cf7a"
              strokeWidth={Math.max(2, cell * 0.12)}
              strokeDasharray={`${cell * 0.25} ${cell * 0.2}`}
              strokeLinecap="round"
            />
          </svg>
        )}
        {Object.entries(pos).map(([id, p]) => {
          const isHero = Boolean(state.party[id]);
          if (!isHero && !visible.has(`${p.x},${p.y}`)) return null;
          const c = state.party[id] ?? state.monsters[id]!;
          const h = heroes.find((x) => x.id === id);
          const down = c.hp.current <= 0;
          const size = cell * 0.96;
          return (
            <motion.button
              key={id}
              className={`board-token${active === id ? " active" : ""}${down ? " down" : ""}`}
              initial={false}
              animate={{
                left: p.x * cell + (cell - size) / 2,
                top: p.y * cell + (cell - size) / 2,
              }}
              transition={{ type: "spring", stiffness: 180, damping: 22 }}
              style={{ width: size, height: size }}
              onClick={(e) => {
                e.stopPropagation();
                if (movable.includes(id)) setSelected(id);
              }}
              title={`${c.name} · ${c.hp.current}/${c.hp.max} HP`}
              aria-label={c.name}
            >
              {isHero && h ? (
                <Token
                  style={h.token ?? defaultToken(h.classId)}
                  size={size}
                  initials={initialsOf(h.name)}
                />
              ) : (
                <span className="foe-token" style={{ fontSize: size * 0.5 }}>
                  ☠
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
