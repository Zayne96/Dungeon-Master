import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { registerDiceStage, type ThrownDie } from "../state/dice-theatre";
import { pace, settingsStore } from "../state/stores";
import { useMotionOk } from "./Ink";

function webglOk(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The full-screen dice tray. Loaded on first throw so the 3D engine never
 * weighs on pages that don't roll. Falls back silently (no 3D) where WebGL or
 * motion is unavailable, and the flat dice in the story still show the result.
 */
export function DiceStage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [rolling, setRolling] = useState(false);
  const { dice3d, gameSpeed } = settingsStore.use();
  const motionOk = useMotionOk();

  useEffect(() => {
    if (!dice3d || gameSpeed === "instant" || !motionOk || !webglOk()) {
      registerDiceStage(null);
      return;
    }
    let stage: import("./dice3d").DiceStageHandle | null = null;
    registerDiceStage(async (dice: ThrownDie[]) => {
      setRolling(true);
      try {
        await new Promise((r) => requestAnimationFrame(r));
        if (!stage && canvas.current)
          stage = (await import("./dice3d")).createDiceStage(canvas.current);
        await stage?.throwDice(dice);
        await new Promise((r) => setTimeout(r, 250 / pace()));
      } finally {
        setRolling(false);
      }
    });
    return () => {
      registerDiceStage(null);
      stage?.dispose();
    };
  }, [dice3d, motionOk, gameSpeed]);

  return (
    <AnimatePresence>
      <motion.div
        className="dice-stage"
        initial={false}
        animate={{ opacity: rolling ? 1 : 0 }}
        transition={{ duration: 0.25 }}
        style={{
          pointerEvents: rolling ? "auto" : "none",
          visibility: rolling ? "visible" : "hidden",
        }}
        aria-hidden={!rolling}
      >
        <canvas ref={canvas} />
      </motion.div>
    </AnimatePresence>
  );
}
