import { Viewport } from "../mini/Viewport";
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
import { defaultToken, initialsOf } from "../screens/creator-logic";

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
  const line: Pt[] = [];
  for (const id of Object.keys(s.monsters)) {
    const spread = near.filter((q) => line.every((p) => Math.hypot(p.x - q.x, p.y - q.y) >= 2));
    place(id, [...spread, ...near, ...m.foes]);
    line.push(out[id]!);
  }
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

/** The part of the map worth showing: everything explored plus a margin, never too tight. */
function framing(map: GameMap, explored: Set<string>, tokens: Pt[]) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const take = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const k of explored) {
    const [x, y] = k.split(",").map(Number) as [number, number];
    take(x, y);
  }
  for (const t of tokens) take(t.x, t.y);
  if (x0 === Infinity) return { x: 0, y: 0, w: map.width, h: map.height };
  const pad = 3;
  let w = Math.max(20, x1 - x0 + 1 + pad * 2);
  let h = Math.max(13, y1 - y0 + 1 + pad * 2);
  w = Math.min(w, map.width);
  h = Math.min(h, map.height);
  const cx = (x0 + x1 + 1) / 2;
  const cy = (y0 + y1 + 1) / 2;
  const x = Math.max(0, Math.min(map.width - w, Math.round(cx - w / 2)));
  const y = Math.max(0, Math.min(map.height - h, Math.round(cy - h / 2)));
  return { x, y, w, h };
}

function FlatBoard({
  map,
  state,
  heroes,
  movable,
  stepsFor,
  onMove,
  compact = false,
  fit = false,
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
  /** Fit the whole map in the space given (the TV), instead of scrolling. */
  fit?: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const fog = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const pos = useMemo(() => boardPositions(map, state), [map, state]);
  const visible = useMemo(() => visibleSet(map, state, pos), [map, state, pos]);
  const explored = useMemo(
    () => new Set([...Object.keys(state.fog), ...visible]),
    [state.fog, visible],
  );
  // On the TV the camera frames what the party has seen, and grows with it.
  const frame = useMemo(
    () => (fit ? framing(map, explored, Object.values(pos)) : null),
    [fit, map, explored, pos],
  );
  // Big enough to read and tap; the board scrolls when it is wider than the view.
  const cell = frame
    ? Math.min(72, Math.max(8, Math.floor(Math.min(size.w / frame.w, size.h / frame.h))))
    : Math.max(compact ? 14 : 30, Math.floor(size.w / map.width));
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  const active =
    selected && movable.includes(selected)
      ? selected
      : (movable.find((id) => state.party[id]) ?? null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({ w: e!.contentRect.width, h: e!.contentRect.height }),
    );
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
    if (!el || !frame) return;
    el.scrollTo({
      // The surface carries half a view of margin on every side, so any spot can be centred.
      left: (frame.x + frame.w / 2) * cell,
      top: (frame.y + frame.h / 2) * cell,
      behavior: "smooth",
    });
  }, [frame, cell]);
  useEffect(() => {
    const el = wrap.current;
    if (!el || !firstHero || fit) return;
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
    <div ref={wrap} className={`board ${compact ? "compact" : ""} ${fit ? "fit" : ""}`}>
      <div
        className="board-surface"
        style={{
          width: map.width * cell,
          height: map.height * cell,
          ...(fit ? { margin: `${size.h / 2}px ${size.w / 2}px` } : {}),
        }}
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

export function Board(props: Parameters<typeof FlatBoard>[0]) {
  const { map, state, heroes, movable, stepsFor, onMove, fit, compact } = props;
  const [flat, setFlat] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [label, setLabel] = useState("");
  const active =
    selected && movable.includes(selected) ? selected : movable.find((id) => state.party[id]);
  const pos = useMemo(() => boardPositions(map, state), [map, state]);
  const visible = useMemo(() => visibleSet(map, state, pos), [map, state, pos]);
  const explored = useMemo(
    () => new Set([...Object.keys(state.fog), ...visible]),
    [state.fog, visible],
  );
  const occupied = (p: Pt) => Object.values(pos).some((q) => q.x === p.x && q.y === p.y);
  const pieces: import("../mini/stage").Piece[] = Object.entries(pos).flatMap(([id, p]) => {
    const enemy = !!state.monsters[id];
    if (enemy && !visible.has(p.x + "," + p.y)) return [];
    const c = state.party[id] ?? state.monsters[id]!,
      h = heroes.find((x) => x.id === id);
    return [
      {
        ...p,
        id,
        enemy,
        name: c.name,
        down: c.hp.current <= 0,
        role: h?.classId ?? c.monsterId ?? "guard",
        race: h?.raceId,
        paint: h?.token?.color,
        trim: h?.token?.frame,
      },
    ];
  });
  const cast = state.scene?.map?.cast ?? [];
  if (cast.length) {
    const blocked = new Set(
      [...map.features, ...map.start, ...map.foes].map((p) => p.x + "," + p.y),
    );
    const origin = map.start[0]!;
    const seats = visibleFrom(map, origin, 7).filter(
      (p) => !blocked.has(p.x + "," + p.y) && isPassable(tileAt(map, p.x, p.y)) && p.y < origin.y,
    );
    const weight = (p: Pt) =>
      Math.abs(Math.hypot(p.x - origin.x, p.y - origin.y) - 3.25) + (p.y === origin.y - 1 ? 2 : 0);
    seats.sort((a, b) => weight(a) - weight(b));
    const spaced: Pt[] = [];
    for (const q of seats)
      if (spaced.every((p) => Math.hypot(p.x - q.x, p.y - q.y) >= 2)) spaced.push(q);
    const order = [...spaced, ...seats.filter((p) => !spaced.includes(p))];
    cast.forEach((name, i) => {
      const p = order[i];
      if (!p || occupied(p) || !visible.has(p.x + "," + p.y)) return;
      const role =
        name
          .toLowerCase()
          .match(/\b(cat|wizard|cleric|druid|ranger|guard|monk|elder|captain)\b/)?.[1] ??
        ["villager", "herbalist", "trader", "traveller"][i % 4]!;
      pieces.push({
        ...p,
        id: "guest-" + i,
        name,
        npc: true,
        role,
        paint: ["#be8544", "#447c7e", "#87485a", "#938356"][i % 4]!,
        trim: "bone",
      });
    });
  }
  if (flat) return <FlatBoard {...props} />;
  return (
    <div className="atlas-wrap">
      <Viewport
        compact={compact}
        failed={() => setFlat(true)}
        world={{ map, pieces, visible, explored, active, fit, cut: false }}
        pick={({ id, point }, click) => {
          if (id) {
            const unit = state.party[id] ?? state.monsters[id];
            if (!unit) {
              setLabel(pieces.find((p) => p.id === id)?.name ?? "");
              return null;
            }
            setLabel(unit.name + " · " + unit.hp.current + "/" + unit.hp.max + " HP");
            if (click && movable.includes(id)) setSelected(id);
            return null;
          }
          setLabel("");
          if (!active || !pos[active] || occupied(point) || !explored.has(point.x + "," + point.y))
            return null;
          const path = findPath(
            map,
            pos[active]!,
            point,
            (p) => occupied(p) || !explored.has(p.x + "," + p.y),
          );
          if (!path) return null;
          const cost = path
            .slice(1)
            .reduce((n, p) => n + (isDifficult(tileAt(map, p.x, p.y)) ? 2 : 1), 0);
          if (cost > stepsFor(active)) {
            setLabel("Out of range");
            return null;
          }
          if (click) {
            const revealed = visibleFrom(map, point, SIGHT[map.kind])
              .filter((p) => !state.fog[p.x + "," + p.y])
              .map((p) => [p.x, p.y] as [number, number]);
            onMove(active, point, revealed);
          } else setLabel(cost * 5 + " ft");
          return path;
        }}
      />
      <div className="map-note">
        {label || (active ? state.party[active]?.name : state.scene?.title)}
      </div>
    </div>
  );
}
