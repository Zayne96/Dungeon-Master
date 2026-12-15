import { useEffect, useRef, useState } from "react";
import type { Pt } from "@dnd/mapgen";
import { stage, type World, type Pick } from "./stage";
export function Viewport({
  world,
  pick,
  failed,
  compact = false,
}: {
  world: World;
  pick?: (h: Pick, click: boolean) => Pt[] | null;
  failed?: () => void;
  compact?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    engine = useRef<ReturnType<typeof stage> | null>(null);
  const action = useRef(pick);
  action.current = pick;
  const [missing, setMissing] = useState(false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const c = ref.current!;
    function fail() {
      setMissing(true);
      failed?.();
    }
    c.addEventListener("webglcontextlost", fail);
    try {
      engine.current = stage(c, world, (hit, click) => action.current?.(hit, click) ?? null);
    } catch (error) {
      console.warn("3D viewport unavailable", error);
      fail();
    }
    return () => {
      c.removeEventListener("webglcontextlost", fail);
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);
  useEffect(() => {
    engine.current?.update({ ...world, cut });
  }, [world, cut]);
  return (
    <div
      className={
        world.map
          ? "atlas" + (compact ? " pocket" : "") + (world.fit ? " fitted" : "")
          : world.showcase
            ? "showcase"
            : "statuette"
      }
    >
      {missing ? (
        <p>3D requires WebGL 2.</p>
      ) : (
        <canvas ref={ref} aria-label={world.map ? "3D adventure map" : "Rotatable miniature"} />
      )}
      {world.map && (
        <div className="camera-tools">
          <button type="button" aria-label="Zoom in" onClick={() => engine.current?.zoom(1.26)}>
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => engine.current?.zoom(1 / 1.26)}
          >
            −
          </button>
          <button type="button" aria-label="Rotate view" onClick={() => engine.current?.rotate()}>
            ↻
          </button>
          <button
            type="button"
            title="Lower walls and trees"
            aria-pressed={cut}
            onClick={() => setCut(!cut)}
          >
            Cutaway
          </button>
          <button type="button" onClick={() => engine.current?.reset()}>
            Recenter
          </button>
        </div>
      )}
    </div>
  );
}
export const emptyWorld = { visible: new Set<string>(), explored: new Set<string>(), cut: false };
export function Portrait({
  role,
  race,
  paint,
  trim,
}: {
  role: string;
  race?: string;
  paint?: string;
  trim?: string;
}) {
  return (
    <Viewport
      world={{
        ...emptyWorld,
        pieces: [{ role, race, paint, trim, id: "figure", name: role, x: 0, y: 0 }],
      }}
    />
  );
}
