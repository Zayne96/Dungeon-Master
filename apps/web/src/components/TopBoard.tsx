/**
 * The phone's board: straight down, like pieces on a table. Lit squares are
 * where your hero can walk, foes are ringed in red, and people, things and
 * ways on carry labels to tap. One finger pans, two zoom, a tap acts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GameMap, Pt } from "@dnd/mapgen";
import type { CampaignState, Character, ScenePoint } from "@dnd/rules-engine";
import { boardPositions, cellKey, heroReach, visibleSet } from "@dnd/dm";
import { drawBoard, drawLightAndFog } from "./board-draw";
import { foeModel, heroModel } from "./board3d/logic";
import { Icon } from "./Icon";

/** Pixels per square the board art is drawn at; the view scales it. */
const ART = 40;
/** Unexplored ground: aged leather, not a black hole. */
const UNKNOWN = "#2a1b11";
const MIN = 14;
const MAX = 72;

const images = new Map<string, HTMLImageElement>();
function portrait(model: string, ready: () => void): HTMLImageElement | null {
  let img = images.get(model);
  if (!img) {
    img = new Image();
    img.src = new URL(`./portraits/${model}.png`, document.baseURI).href;
    images.set(model, img);
  }
  if (img.complete) return img.naturalWidth ? img : null;
  img.addEventListener("load", ready, { once: true });
  return null;
}

export type BoardTap =
  | { kind: "square"; at: Pt; feet: number | null; path: Pt[] | null }
  | { kind: "creature"; id: string }
  | { kind: "point"; point: ScenePoint };

interface View {
  x: number;
  y: number;
  cell: number;
}

export function TopBoard({
  map,
  state: s,
  heroes,
  heroId,
  speed,
  canWalk,
  target,
  path,
  onTap,
}: {
  map: GameMap;
  state: CampaignState;
  heroes: Character[];
  heroId: string;
  speed: number;
  /** Light the squares the hero can walk to. */
  canWalk: boolean;
  target?: string | null;
  /** A walk being considered. */
  path?: Pt[] | null;
  onTap: (t: BoardTap) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const view = useRef<View>({ x: 0, y: 0, cell: 36 });
  const goal = useRef<View | null>(null);
  const [strayed, setStrayed] = useState(false);

  const pos = useMemo(() => boardPositions(map, s), [map, s]);
  const visible = useMemo(() => visibleSet(map, s, pos), [map, s, pos]);
  const explored = useMemo(() => new Set([...Object.keys(s.fog), ...visible]), [s.fog, visible]);
  const walk = useMemo(
    () => (canWalk ? heroReach(s, heroId, speed) : null),
    [canWalk, s, heroId, speed],
  );
  const points = useMemo(
    () =>
      (s.scene?.points ?? []).filter(
        (p) => p.x !== undefined && p.y !== undefined && explored.has(`${p.x},${p.y}`),
      ) as (ScenePoint & Pt)[],
    [s.scene?.points, explored],
  );

  // Art layers, redrawn only when they change
  const base = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = map.width * ART;
    c.height = map.height * ART;
    drawBoard(c.getContext("2d")!, map, ART);
    return c;
  }, [map]);
  const fog = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = map.width * 12;
    c.height = map.height * 12;
    drawLightAndFog(c.getContext("2d")!, map, 12, visible, explored, UNKNOWN);
    return c;
  }, [map, visible, explored]);

  // Pieces glide to their squares
  const glide = useRef(new Map<string, Pt>());
  const paint = useRef<() => boolean>(() => false);
  const frame = useRef(0);
  const redraw = useCallback(() => {
    if (frame.current) return;
    const tick = () => {
      frame.current = 0;
      if (paint.current()) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const home = useCallback((): View => {
    const me = pos[heroId] ?? map.start[0] ?? { x: map.width / 2, y: map.height / 2 };
    let [x0, y0, x1, y1] = [me.x, me.y, me.x, me.y];
    const take = (p: Pt | undefined) => {
      if (!p) return;
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    };
    // A fight shows everyone in it; otherwise you and what is close by.
    if (s.combat) for (const m of Object.values(s.monsters)) if (m.hp.current > 0) take(pos[m.id]);
    for (const p of Object.keys(s.party))
      if (pos[p] && Math.hypot(pos[p].x - me.x, pos[p].y - me.y) < 9) take(pos[p]);
    if (!s.combat) for (const p of points) if (Math.hypot(p.x - me.x, p.y - me.y) < 6) take(p);
    const cell = Math.max(
      24,
      Math.min(44, (size.w || 360) / (x1 - x0 + 4), (size.h || 300) / (y1 - y0 + 4)),
    );
    // Don't spend half the screen on ground nobody has seen
    let [ex0, ey0, ex1, ey1] = [map.width, map.height, 0, 0];
    for (const k of explored) {
      const [x, y] = k.split(",").map(Number) as [number, number];
      ex0 = Math.min(ex0, x);
      ey0 = Math.min(ey0, y);
      ex1 = Math.max(ex1, x + 1);
      ey1 = Math.max(ey1, y + 1);
    }
    const keep = (at: number, lo: number, hi: number, half: number, near: number) => {
      const a = lo - 0.7 + half;
      const b = hi + 0.7 - half;
      const v = a > b ? (lo + hi) / 2 : Math.max(a, Math.min(b, at));
      // Your own piece always stays well inside the frame
      return Math.max(near + 1 - half, Math.min(near + half - 1, v));
    };
    return {
      x: keep((x0 + x1 + 1) / 2, ex0, ex1, size.w / cell / 2, me.x + 0.5),
      y: keep((y0 + y1 + 1) / 2, ey0, ey1, size.h / cell / 2, me.y + 0.5),
      cell,
    };
  }, [pos, heroId, map, s.combat, s.monsters, s.party, points, explored, size]);

  // Follow the action until the player looks somewhere else themselves
  const settled = useRef("");
  useEffect(() => {
    if (!size.w) return;
    const scene = `${map.seed}:${map.kind}`;
    if (settled.current !== scene) {
      settled.current = scene;
      view.current = home();
      goal.current = null;
      setStrayed(false);
    } else if (!strayed) goal.current = home();
    redraw();
  }, [home, map, size, strayed, redraw]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({ w: Math.round(e!.contentRect.width), h: Math.round(e!.contentRect.height) }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  paint.current = () => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !size.w) return false;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (c.width !== size.w * dpr || c.height !== size.h * dpr) {
      c.width = size.w * dpr;
      c.height = size.h * dpr;
    }
    let moving = false;
    const v = view.current;
    if (goal.current) {
      const g = goal.current;
      v.x += (g.x - v.x) * 0.16;
      v.y += (g.y - v.y) * 0.16;
      v.cell += (g.cell - v.cell) * 0.16;
      if (Math.abs(g.x - v.x) + Math.abs(g.y - v.y) + Math.abs(g.cell - v.cell) / 20 < 0.02) {
        view.current = { ...g };
        goal.current = null;
      } else moving = true;
    }
    const { x, y, cell } = view.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = UNKNOWN;
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.translate(size.w / 2 - x * cell, size.h / 2 - y * cell);
    ctx.imageSmoothingQuality = "high";
    const W = map.width * cell;
    const H = map.height * cell;
    ctx.drawImage(base, 0, 0, W, H);
    // Lift the shadows: this is a board to read, not a room to creep through
    ctx.fillStyle = "rgba(255, 226, 170, 0.10)";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(fog, 0, 0, W, H);

    const mid = (p: Pt) => [(p.x + 0.5) * cell, (p.y + 0.5) * cell] as const;
    if (walk) {
      ctx.fillStyle = s.combat ? "rgba(120, 200, 255, 0.24)" : "rgba(255, 226, 160, 0.07)";
      ctx.strokeStyle = "rgba(170, 225, 255, 0.45)";
      ctx.lineWidth = 1;
      const g = Math.max(1, cell * 0.05);
      for (const k of walk.stops) {
        if (!explored.has(k)) continue;
        const [cx, cy] = k.split(",").map(Number) as [number, number];
        ctx.beginPath();
        ctx.roundRect(cx * cell + g, cy * cell + g, cell - 2 * g, cell - 2 * g, cell * 0.14);
        ctx.fill();
        if (s.combat) ctx.stroke();
      }
    }
    if (path && path.length > 1) {
      ctx.strokeStyle = "#ffe39a";
      ctx.lineWidth = Math.max(3, cell * 0.13);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash([cell * 0.02, cell * 0.28]);
      ctx.beginPath();
      path.forEach((p, i) => (i ? ctx.lineTo(...mid(p)) : ctx.moveTo(...mid(p))));
      ctx.stroke();
      ctx.setLineDash([]);
      const [ex, ey] = mid(path.at(-1)!);
      ctx.lineWidth = Math.max(2, cell * 0.07);
      ctx.strokeRect(ex - cell * 0.45, ey - cell * 0.45, cell * 0.9, cell * 0.9);
    }

    const tag = (text: string, cx: number, top: number, color: string, fill: string) => {
      const px = Math.max(10.5, Math.min(14, cell * 0.32));
      ctx.font = `600 ${px}px "EB Garamond", Georgia, serif`;
      const short = text.length > 20 ? `${text.slice(0, 19)}…` : text;
      const w = ctx.measureText(short).width + 10;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(cx - w / 2, top, w, px + 6, 5);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(short, cx, top + (px + 6) / 2 + 0.5);
    };

    // People, things and ways on
    for (const p of points) {
      const [cx, cy] = mid(p);
      const done = s.scene?.visited?.includes(p.id);
      const r = cell * (p.kind === "person" ? 0.4 : 0.3);
      const color = p.kind === "way" ? "#9fd8ff" : p.kind === "person" ? "#a6e3a1" : "#ffe39a";
      ctx.globalAlpha = done ? 0.6 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 7);
      ctx.fillStyle = "rgba(18, 11, 7, 0.88)";
      ctx.fill();
      ctx.lineWidth = Math.max(2, cell * 0.06);
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${r * 1.25}px "Cormorant SC", Georgia, serif`;
      ctx.fillText(
        p.kind === "way" ? "➜" : p.kind === "person" ? p.label.replace(/^The /, "")[0]! : "?",
        cx,
        cy + r * 0.08,
      );
      if (!s.combat) tag(p.label, cx, cy + r + 3, color, "rgba(12, 7, 4, 0.8)");
      ctx.globalAlpha = 1;
    }

    // Pieces
    const turnId = s.combat?.order[s.combat.turn]?.id;
    for (const id of glide.current.keys()) if (!pos[id]) glide.current.delete(id);
    const order = Object.entries(pos).sort(
      ([a], [b]) => Number(a === heroId) - Number(b === heroId),
    );
    for (const [id, to] of order) {
      const who = s.party[id] ?? s.monsters[id];
      if (!who) continue;
      const isHero = who.kind === "pc";
      if (!isHero && !visible.has(cellKey(to))) continue;
      const at = glide.current.get(id) ?? { ...to };
      glide.current.set(id, at);
      const dx = to.x - at.x;
      const dy = to.y - at.y;
      if (Math.abs(dx) + Math.abs(dy) > 0.01) {
        at.x += dx * 0.2;
        at.y += dy * 0.2;
        moving = true;
      } else Object.assign(at, to);
      const [cx, cy] = mid(at);
      const r = cell * 0.43;
      const down = who.hp.current <= 0;
      ctx.globalAlpha = down ? 0.55 : 1;
      if (id === turnId || id === target) {
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.28, 0, 7);
        ctx.fillStyle = id === target ? "rgba(255, 90, 60, 0.42)" : "rgba(255, 220, 130, 0.42)";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(cx, cy + cell * 0.05, r, 0, 7);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 7);
      ctx.fillStyle = isHero ? "#54402a" : "#4a1c16";
      ctx.fill();
      ctx.clip();
      const h = heroes.find((q) => q.id === id);
      const model = isHero
        ? heroModel(h?.classId ?? "")
        : foeModel(who.monsterId ?? who.name.toLowerCase()).model;
      const img = portrait(model, redraw);
      if (img) ctx.drawImage(img, cx - r * 1.1, cy - r * 1.05, r * 2.2, r * 2.2);
      ctx.restore();
      // The rim doubles as the health bar
      const pct = Math.max(0, Math.min(1, who.hp.current / Math.max(1, who.hp.max)));
      ctx.lineWidth = Math.max(2.5, cell * 0.1);
      ctx.strokeStyle = "rgba(10, 6, 4, 0.9)";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 7);
      ctx.stroke();
      ctx.lineWidth = Math.max(2, cell * 0.07);
      ctx.strokeStyle = !isHero ? "#ff6a4d" : id === heroId ? "#ffe39a" : "#8fd694";
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
      if (id === target || (isHero && id !== heroId && cell >= 30))
        tag(who.name, cx, cy + r + 3, isHero ? "#e9f7e6" : "#ffd3c7", "rgba(12, 7, 4, 0.8)");
      // Foes of a kind are told apart by number
      const n = !isHero && /(\d+)$/.exec(who.name)?.[1];
      if (n) {
        const q = Math.max(7, cell * 0.17);
        ctx.beginPath();
        ctx.arc(cx + r * 0.78, cy - r * 0.78, q, 0, 7);
        ctx.fillStyle = "#7a1a10";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#ffd3c7";
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `700 ${q * 1.35}px "EB Garamond", Georgia, serif`;
        ctx.fillText(n, cx + r * 0.78, cy - r * 0.78 + 0.5);
      }
      ctx.globalAlpha = 1;
    }
    return moving;
  };
  useEffect(redraw);

  // Fingers
  const touch = useRef(new Map<number, Pt>());
  const start = useRef<{ at: Pt; moved: boolean; gap: number; view: View } | null>(null);
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const middle = () => {
    const ps = [...touch.current.values()];
    return {
      x: ps.reduce((n, p) => n + p.x, 0) / ps.length,
      y: ps.reduce((n, p) => n + p.y, 0) / ps.length,
    };
  };
  const gap = () => {
    const [a, b] = [...touch.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const clamp = (v: View): View => ({
    x: Math.max(0, Math.min(map.width, v.x)),
    y: Math.max(0, Math.min(map.height, v.y)),
    cell: Math.max(MIN, Math.min(MAX, v.cell)),
  });
  const begin = (moved: boolean) => {
    start.current = { at: middle(), moved, gap: gap(), view: { ...view.current } };
  };

  const tap = (p: Pt) => {
    const { x, y, cell } = view.current;
    const fx = (p.x - size.w / 2) / cell + x;
    const fy = (p.y - size.h / 2) / cell + y;
    const at = { x: Math.floor(fx), y: Math.floor(fy) };
    // Forgiving: fingers are wider than squares, so the nearest piece within reach wins
    const near = Math.max(0.6, 24 / cell);
    const dist = (q: Pt) => Math.hypot(q.x + 0.5 - fx, q.y + 0.5 - fy);
    const creature = Object.entries(pos)
      .filter(
        ([id, q]) => id !== heroId && (s.party[id] || visible.has(cellKey(q))) && dist(q) < near,
      )
      .sort((a, b) => dist(a[1]) - dist(b[1]))[0];
    if (creature) return onTap({ kind: "creature", id: creature[0] });
    const point = s.combat
      ? undefined
      : points
          .filter(
            (q) =>
              dist(q) < near ||
              (Math.abs(q.x + 0.5 - fx) < 1.2 && fy > q.y + 0.5 && fy < q.y + 1.4),
          )
          .sort((a, b) => dist(a) - dist(b))[0];
    if (point) return onTap({ kind: "point", point });
    const k = cellKey(at);
    const ok = walk?.stops.has(k) && explored.has(k);
    onTap({
      kind: "square",
      at,
      feet: ok ? walk!.reach.cost.get(k)! : null,
      path: ok ? walk!.reach.path(at) : null,
    });
  };

  return (
    <div ref={wrap} className="topboard">
      <canvas
        ref={canvas}
        // Its own size, not the frame's: a frame mid-resize must not stretch the pieces
        style={size.w ? { width: size.w, height: size.h } : undefined}
        role="application"
        aria-label="The board. Tap a lit square to walk, or a piece to see what you can do."
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          touch.current.set(e.pointerId, local(e));
          begin(touch.current.size > 1);
        }}
        onPointerMove={(e) => {
          if (!touch.current.has(e.pointerId) || !start.current) return;
          touch.current.set(e.pointerId, local(e));
          const m = middle();
          const st = start.current;
          if (!st.moved && Math.hypot(m.x - st.at.x, m.y - st.at.y) < 9) return;
          if (!st.moved) st.moved = true;
          const zoom = st.gap ? gap() / st.gap : 1;
          const cell = Math.max(MIN, Math.min(MAX, st.view.cell * zoom));
          // The spot under the fingers stays under the fingers
          const wx = (st.at.x - size.w / 2) / st.view.cell + st.view.x;
          const wy = (st.at.y - size.h / 2) / st.view.cell + st.view.y;
          view.current = clamp({
            x: wx - (m.x - size.w / 2) / cell,
            y: wy - (m.y - size.h / 2) / cell,
            cell,
          });
          goal.current = null;
          if (!strayed) setStrayed(true);
          redraw();
        }}
        onPointerUp={(e) => {
          const st = start.current;
          const p = local(e);
          touch.current.delete(e.pointerId);
          if (touch.current.size) return begin(true);
          start.current = null;
          if (st && !st.moved) tap(p);
        }}
        onPointerCancel={(e) => {
          touch.current.delete(e.pointerId);
          start.current = null;
        }}
        onWheel={(e) => {
          view.current = clamp({
            ...view.current,
            cell: view.current.cell * (e.deltaY < 0 ? 1.12 : 0.89),
          });
          goal.current = null;
          setStrayed(true);
          redraw();
        }}
      />
      {strayed && (
        <button
          className="topboard-home"
          onClick={() => setStrayed(false)}
          aria-label="Back to my hero"
        >
          <Icon name="compass" size={20} /> My hero
        </button>
      )}
    </div>
  );
}
