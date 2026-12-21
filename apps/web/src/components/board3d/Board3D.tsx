import { useEffect, useMemo, useRef, useState } from "react";
import { findPath, isDifficult, tileAt, visibleFrom, type GameMap, type Pt } from "@dnd/mapgen";
import { Board, boardPositions, SIGHT, visibleSet } from "../Board";
import { BoardEngine, type MiniSpec } from "./engine";
import { foeModel, heroModel } from "./assets";
import { reachable } from "./logic";

type Insets = { top: number; right: number; bottom: number; left: number };
type Props = Parameters<typeof Board>[0] & { insets?: Insets };

/** Is WebGL there at all? Old or locked-down browsers get the flat board. */
function webglOk() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function Board3D(props: Props) {
  const [ok] = useState(webglOk);
  const [failed, setFailed] = useState(false);
  if (!ok || failed) {
    const { insets: _insets, ...flat } = props;
    return <Board {...flat} />;
  }
  return <Board3DInner {...props} onFail={() => setFailed(true)} />;
}

const BIG = /ogre|troll|owlbear|giant|bear|dragon|sentinel|elemental|wolf/;

/** The part of the map worth showing: everything explored plus a margin. */
function framing(map: GameMap, explored: Set<string>, tokens: Pt[], minW: number, minH: number) {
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
  if (x0 === Infinity) return [0, 0, map.width - 1, map.height - 1] as const;
  const grow = (a: number, b: number, min: number, max: number) => {
    const need = Math.max(0, min - (b - a + 1));
    a -= Math.ceil(need / 2);
    b += Math.floor(need / 2);
    return [Math.max(0, a - 1), Math.min(max - 1, b + 1)] as const;
  };
  const [ax, bx] = grow(x0, x1, minW, map.width);
  const [ay, by] = grow(y0, y1, minH, map.height);
  return [ax, ay, bx, by] as const;
}

function Board3DInner({
  map,
  state,
  heroes,
  movable,
  stepsFor,
  onMove,
  compact = false,
  fit = false,
  insets,
  onFail,
}: Props & { onFail: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<BoardEngine | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  const pos = useMemo(() => boardPositions(map, state), [map, state]);
  const visible = useMemo(() => visibleSet(map, state, pos), [map, state, pos]);
  const explored = useMemo(
    () => new Set([...Object.keys(state.fog), ...visible]),
    [state.fog, visible],
  );
  const active =
    selected && movable.includes(selected)
      ? selected
      : (movable.find((id) => state.party[id]) ?? null);
  const turnId = state.combat ? (state.combat.order[state.combat.turn]?.id ?? null) : null;

  // Start and stop the engine with the component
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let e: BoardEngine;
    try {
      e = new BoardEngine(el);
    } catch {
      onFail();
      return;
    }
    engine.current = e;
    const ro = new ResizeObserver(([r]) => {
      e.resize(r!.contentRect.width, r!.contentRect.height);
    });
    ro.observe(el);
    e.resize(el.clientWidth, el.clientHeight);
    return () => {
      ro.disconnect();
      e.dispose();
      engine.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    setLoading(true);
    e.setMap(map).then(
      () => setLoading(false),
      () => onFail(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    engine.current?.setLook({ explored, visible });
  }, [explored, visible, loading]);

  // Miniatures
  useEffect(() => {
    const e = engine.current;
    if (!e || loading) return;
    e.setCombat(Boolean(state.combat));
    const specs: MiniSpec[] = Object.entries(pos).map(([id, p]) => {
      const c = state.party[id] ?? state.monsters[id]!;
      const hero = Boolean(state.party[id]);
      const h = heroes.find((x) => x.id === id);
      const foe = foeModel(c.monsterId ?? c.name.toLowerCase());
      const big = !hero && BIG.test(c.monsterId ?? c.name.toLowerCase());
      return {
        id,
        name: c.name,
        model: hero ? heroModel(h?.classId ?? "fighter") : foe.model,
        ...(hero || !foe.tint ? {} : { tint: foe.tint }),
        ...(big ? { scale: /dragon|giant/.test(c.monsterId ?? "") ? 1.6 : 1.3 } : {}),
        hero,
        hp: c.hp.current,
        maxHp: c.hp.max,
        at: p,
        shown: hero || visible.has(`${p.x},${p.y}`),
      };
    });
    void e.setMinis(specs);
  }, [pos, state.party, state.monsters, state.combat, heroes, visible, loading]);

  // Who acts: attacks show as a swing toward the target
  const lastStory = state.story[state.story.length - 1];
  useEffect(() => {
    const e = engine.current;
    if (
      !e ||
      !lastStory ||
      lastStory.kind !== "roll" ||
      !/attack|hits|misses/i.test(lastStory.text)
    )
      return;
    const all = { ...state.party, ...state.monsters };
    const by = Object.values(all).find((c) => c.name === lastStory.speaker);
    const target = Object.values(all).find(
      (c) => c.id !== by?.id && lastStory.text.includes(c.name),
    );
    if (by && target) e.attack(by.id, target.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastStory?.id]);

  useEffect(() => {
    engine.current?.setRings(turnId, active);
  }, [turnId, active]);

  // Camera framing
  const focus = active
    ? pos[active]
    : Object.keys(state.party)
        .map((id) => pos[id])
        .find(Boolean);
  const box = useMemo(() => {
    if (fit) {
      // Frame the people on the board, so the miniatures stay big enough to read.
      const shown = Object.entries(pos)
        .filter(([id, p]) => state.party[id] || visible.has(`${p.x},${p.y}`))
        .map(([, p]) => p);
      const near = new Set<string>();
      for (const p of shown)
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++)
            if (explored.has(`${p.x + dx},${p.y + dy}`)) near.add(`${p.x + dx},${p.y + dy}`);
      return framing(map, map.kind === "dungeon" ? explored : near, shown, 16, 10);
    }
    const f = focus ?? map.start[0] ?? { x: 0, y: 0 };
    const w = compact ? 9 : 13;
    const h = compact ? 9 : 9;
    return [
      f.x - Math.floor(w / 2),
      f.y - Math.floor(h / 2),
      f.x + Math.floor(w / 2),
      f.y + Math.floor(h / 2),
    ] as const;
  }, [fit, map, explored, pos, focus, compact, visible, state.party]);
  useEffect(() => {
    engine.current?.setInsets(insets ?? { top: 0, right: 0, bottom: 0, left: 0 });
  }, [insets?.top, insets?.right, insets?.bottom, insets?.left]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  useEffect(() => {
    const e = engine.current;
    if (!e || loading) return;
    e.frame(box[0], box[1], box[2], box[3], first.current);
    first.current = false;
  }, [box, loading, insets?.top, insets?.right, insets?.bottom, insets?.left]);

  // Reach and path preview
  const occupied = (p: Pt) => Object.values(pos).some((q) => q.x === p.x && q.y === p.y);
  const inCombat = Boolean(state.combat);
  const steps = active ? stepsFor(active) : 0;
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    const from = active ? pos[active] : undefined;
    e.setReach(
      from && inCombat && Number.isFinite(steps) && steps > 0
        ? reachable(map, from, steps, occupied)
        : [],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, pos, inCombat, steps, map]);

  const pathTo = (to: Pt) => {
    if (!active) return null;
    const from = pos[active];
    if (!from) return null;
    if (!explored.has(`${to.x},${to.y}`)) return null;
    const path = findPath(map, from, to, occupied);
    if (!path || occupied(to)) return null;
    let cost = 0;
    for (const p of path.slice(1)) cost += isDifficult(tileAt(map, p.x, p.y)) ? 2 : 1;
    return cost <= stepsFor(active) ? path : null;
  };
  useEffect(() => {
    engine.current?.setPath(hover ? pathTo(hover) : null, hover);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, active, pos]);

  // Pointer: tap to select or move, drag to pan, wheel or pinch to zoom
  const drag = useRef<{ x: number; y: number; moved: boolean; id: number } | null>(null);
  const pinch = useRef(new Map<number, { x: number; y: number }>());
  const pinchDist = useRef(0);
  const onDown = (ev: React.PointerEvent) => {
    pinch.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch.current.size === 2) {
      const [a, b] = [...pinch.current.values()];
      pinchDist.current = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
    drag.current = { x: ev.clientX, y: ev.clientY, moved: false, id: ev.pointerId };
  };
  const onMoveP = (ev: React.PointerEvent) => {
    const e = engine.current;
    if (!e) return;
    if (pinch.current.has(ev.pointerId))
      pinch.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch.current.size === 2) {
      const [a, b] = [...pinch.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinchDist.current) e.zoomBy(pinchDist.current / d);
      pinchDist.current = d;
      if (drag.current) drag.current.moved = true;
      return;
    }
    const dr = drag.current;
    if (dr && dr.id === ev.pointerId) {
      const dx = ev.clientX - dr.x;
      const dy = ev.clientY - dr.y;
      if (dr.moved || Math.hypot(dx, dy) > 8) {
        dr.moved = true;
        e.panBy(dx, dy);
        dr.x = ev.clientX;
        dr.y = ev.clientY;
      }
      return;
    }
    if (ev.pointerType === "mouse") {
      const hit = e.pick(ev.clientX, ev.clientY);
      const c = hit?.cell ?? null;
      if (c?.x !== hover?.x || c?.y !== hover?.y) setHover(c);
    }
  };
  const onUp = (ev: React.PointerEvent) => {
    pinch.current.delete(ev.pointerId);
    if (pinch.current.size < 2) pinchDist.current = 0;
    const dr = drag.current;
    drag.current = null;
    if (!dr || dr.moved || dr.id !== ev.pointerId) return;
    const e = engine.current;
    const hit = e?.pick(ev.clientX, ev.clientY);
    if (!hit) return;
    if (hit.miniId && movable.includes(hit.miniId)) {
      setSelected(hit.miniId);
      return;
    }
    const path = pathTo(hit.cell);
    if (!active || !path) {
      // On touch, the first tap shows the path; a second tap on the same square moves.
      setHover(hit.cell);
      return;
    }
    if (ev.pointerType !== "mouse" && (hover?.x !== hit.cell.x || hover?.y !== hit.cell.y)) {
      setHover(hit.cell);
      return;
    }
    const known = new Set(Object.keys(state.fog));
    const revealed = visibleFrom(map, hit.cell, SIGHT[map.kind])
      .filter((c) => !known.has(`${c.x},${c.y}`))
      .map((c) => [c.x, c.y] as [number, number]);
    setHover(null);
    onMove(active, hit.cell, revealed);
  };

  return (
    <div
      ref={host}
      className={`board3d${compact ? " compact" : ""}${fit ? " fit" : ""}`}
      onPointerDown={onDown}
      onPointerMove={onMoveP}
      onPointerUp={onUp}
      onPointerCancel={(ev) => {
        pinch.current.delete(ev.pointerId);
        drag.current = null;
      }}
      onPointerLeave={(ev) => ev.pointerType === "mouse" && setHover(null)}
      onWheel={(ev) => engine.current?.zoomBy(ev.deltaY > 0 ? 1.1 : 0.9)}
      onDoubleClick={() => engine.current?.resetView()}
      role="application"
      aria-label="Battle map. Tap your hero, then tap a square to see the path, and tap again to move."
    >
      {loading && (
        <div className="board3d-loading">
          <span className="spinner" aria-hidden />
          Setting the table…
        </div>
      )}
    </div>
  );
}
