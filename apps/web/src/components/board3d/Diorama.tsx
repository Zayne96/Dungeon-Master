/**
 * The phone's board: the same lit miniature world as the big screen, seen
 * from nearly overhead so it reads like a map. It fills the screen behind the
 * controls. One finger looks around, two zoom, a tap acts.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Pt } from "@dnd/mapgen";
import { boardPositions, heroReach, visibleSet } from "@dnd/dm";
import { Icon } from "../Icon";
import { TopBoard } from "../TopBoard";
import { webglOk } from "./Board3D";
import { BoardEngine } from "./engine";
import { placed, useStage, useTheme } from "./stage";

type Props = Parameters<typeof TopBoard>[0] & {
  /** Height of the controls lying over the top and bottom of the board. */
  insets: { top: number; bottom: number };
  mood?: string | undefined;
  /** Make the knocks and blows here (when no big screen does). */
  sounds: boolean;
};

export function Diorama(props: Props) {
  const [ok, setOk] = useState(webglOk);
  if (ok) return <Inner {...props} onFail={() => setOk(false)} />;
  const { insets, mood: _m, sounds: _s, ...flat } = props;
  return (
    <div className="diorama-flat" style={{ top: insets.top, bottom: insets.bottom }}>
      <TopBoard {...flat} />
    </div>
  );
}

function Inner({
  map,
  state: s,
  heroes,
  heroId,
  speed,
  canWalk,
  target,
  path,
  onTap,
  insets,
  mood,
  sounds,
  onFail,
}: Props & { onFail: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<BoardEngine | null>(null);
  const [loading, setLoading] = useState(true);
  const [strayed, setStrayed] = useState(false);
  const theme = useTheme(map, s.scene, s.name);
  const pos = useMemo(() => boardPositions(map, s), [map, s]);
  const visible = useMemo(() => visibleSet(map, s, pos), [map, s, pos]);
  const explored = useMemo(() => new Set([...Object.keys(s.fog), ...visible]), [s.fog, visible]);
  const walk = useMemo(
    () => (canWalk ? heroReach(s, heroId, speed) : null),
    [canWalk, s, heroId, speed],
  );
  const points = useMemo(
    () => placed(s.scene?.points).filter((p) => explored.has(`${p.x},${p.y}`)),
    [s.scene?.points, explored],
  );

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let e: BoardEngine;
    try {
      e = new BoardEngine(el, { view: "above" });
    } catch {
      onFail();
      return;
    }
    engine.current = e;
    // A phone that takes the graphics away gets the flat board, not a blank one
    const lost = (ev: Event) => {
      ev.preventDefault();
      onFail();
    };
    e.renderer.domElement.addEventListener("webglcontextlost", lost);
    const ro = new ResizeObserver(([r]) => e.resize(r!.contentRect.width, r!.contentRect.height));
    ro.observe(el);
    e.resize(el.clientWidth, el.clientHeight);
    return () => {
      ro.disconnect();
      e.renderer.domElement.removeEventListener("webglcontextlost", lost);
      e.dispose();
      engine.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = useRef(true);
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    setLoading(true);
    first.current = true;
    setStrayed(false);
    e.resetView();
    e.setMap(map, theme).then(() => setLoading(false), onFail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, theme]);

  useStage({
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
    active: heroId,
    target: target ?? null,
  });

  // Where to look: you, whoever is near, and in a fight everyone in it
  const box = useMemo(() => {
    const me = pos[heroId] ?? map.start[0] ?? { x: map.width >> 1, y: map.height >> 1 };
    let [x0, y0, x1, y1] = [me.x, me.y, me.x, me.y];
    const take = (p: Pt | undefined, far: number) => {
      if (!p || Math.hypot(p.x - me.x, p.y - me.y) > far) return;
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    };
    for (const id of Object.keys(s.party)) take(pos[id], 8);
    if (s.combat)
      for (const m of Object.values(s.monsters)) {
        const p = pos[m.id];
        if (m.hp.current > 0 && p && visible.has(`${p.x},${p.y}`)) take(p, 12);
      }
    else for (const p of points) take(p, 5);
    // Never so close that the place itself is lost
    const grow = (a: number, b: number, min: number) => {
      const need = Math.max(0, min - (b - a + 1)) / 2;
      return [a - need, b + need] as const;
    };
    const [ax, bx] = grow(x0, x1, 7);
    const [ay, by] = grow(y0, y1, 6);
    return [ax, ay, bx, by] as const;
  }, [pos, heroId, map, s.party, s.combat, s.monsters, points, visible]);
  const top = insets.top;
  const bottom = insets.bottom;
  useEffect(() => {
    const e = engine.current;
    if (!e || loading) return;
    e.setInsets({ top, bottom, left: 0, right: 0 });
    e.frame(...box, first.current);
    first.current = false;
  }, [box, loading, top, bottom]);

  const fighting = Boolean(s.combat);
  useEffect(() => {
    engine.current?.setReach(
      walk && fighting
        ? [...walk.stops]
            .filter((k) => explored.has(k))
            .map((k) => {
              const [x, y] = k.split(",").map(Number) as [number, number];
              return { x, y };
            })
        : [],
    );
  }, [walk, fighting, explored, loading]);
  useEffect(() => {
    engine.current?.setPath(path ?? null, path?.at(-1) ?? null);
  }, [path, loading]);

  // Fingers
  const touch = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number; moved: boolean; gap: number } | null>(null);
  const middle = () => {
    const ps = [...touch.current.values()];
    return {
      x: ps.reduce((n, p) => n + p.x, 0) / ps.length,
      y: ps.reduce((n, p) => n + p.y, 0) / ps.length,
      gap: ps.length > 1 ? Math.hypot(ps[0]!.x - ps[1]!.x, ps[0]!.y - ps[1]!.y) : 0,
    };
  };
  const begin = (moved: boolean) => {
    start.current = { ...middle(), moved };
  };
  const tap = (x: number, y: number) => {
    const hit = engine.current?.pick(x, y);
    if (!hit) return;
    navigator.vibrate?.(8);
    const { cell, miniId } = hit;
    const at = (id: string) => points.find((p) => p.id === id);
    if (miniId && (s.party[miniId] || s.monsters[miniId]) && miniId !== heroId)
      return onTap({ kind: "creature", id: miniId });
    const near = points
      // Its own square, or the one behind it, where its name floats
      .filter((p) => p.x === cell.x && (p.y === cell.y || p.y === cell.y + 1))
      .sort((a, b) => a.y - b.y)[0];
    const point = (miniId && at(miniId)) || near;
    if (point && !fighting) return onTap({ kind: "point", point });
    const k = `${cell.x},${cell.y}`;
    const ok = walk?.stops.has(k) && explored.has(k);
    onTap({
      kind: "square",
      at: cell,
      feet: ok ? walk!.reach.cost.get(k)! : null,
      path: ok ? walk!.reach.path(cell) : null,
    });
  };

  return (
    <div className={`diorama${loading ? " waiting" : ""}`}>
      <div
        ref={host}
        className="diorama-stage"
        role="application"
        aria-label="The board. Tap a lit square to move, or a piece to see what you can do."
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          begin(touch.current.size > 1);
        }}
        onPointerMove={(e) => {
          const st = start.current;
          if (!st || !touch.current.has(e.pointerId)) return;
          touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const m = middle();
          if (!st.moved && Math.hypot(m.x - st.x, m.y - st.y) < 9) return;
          engine.current?.panBy(m.x - st.x, m.y - st.y);
          if (st.gap && m.gap) engine.current?.zoomBy(st.gap / m.gap);
          start.current = { ...m, moved: true };
        }}
        onPointerUp={(e) => {
          const st = start.current;
          touch.current.delete(e.pointerId);
          if (touch.current.size) return begin(true);
          start.current = null;
          if (st && !st.moved) tap(e.clientX, e.clientY);
          else setStrayed(Boolean(engine.current?.strayed));
        }}
        onPointerCancel={(e) => {
          touch.current.delete(e.pointerId);
          start.current = null;
        }}
        onWheel={(e) => {
          engine.current?.zoomBy(e.deltaY > 0 ? 1.1 : 0.9);
          setStrayed(Boolean(engine.current?.strayed));
        }}
      />
      {strayed && (
        <button
          className="topboard-home"
          style={{ bottom: bottom + 10 }}
          onClick={() => {
            engine.current?.resetView();
            setStrayed(false);
          }}
          aria-label="Back to my hero"
        >
          <Icon name="compass" size={20} /> My hero
        </button>
      )}
    </div>
  );
}
