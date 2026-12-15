import { playDice, type ThrownDie } from "./dice-theatre";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  EventLog,
  roll,
  rollD20,
  type GameEvent,
  type RollEvent,
  type RollMode,
} from "@dnd/rules-engine";

interface DiceApi {
  log: readonly GameEvent[];
  latest: RollEvent | null;
  mode: RollMode;
  setMode: (m: RollMode) => void;
  rollTest: (
    label: string,
    modifier: number,
    actor?: string,
    opts?: { critRange?: number },
  ) => RollEvent;
  rollDice: (label: string, notation: string, actor?: string) => RollEvent;
  clear: () => void;
}

const Ctx = createContext<DiceApi | null>(null);

export function DiceProvider({ children }: { children: ReactNode }) {
  const [log, setLog] = useState(() => new EventLog<GameEvent>());
  const [events, setEvents] = useState<readonly GameEvent[]>([]);
  const [mode, setMode] = useState<RollMode>("normal");

  const push = useCallback(
    (e: Omit<RollEvent, "id" | "at">) => {
      const full = log.append(e) as RollEvent;
      // Throw the 3D dice first (if enabled); the tray shows the result as they settle.
      const dice: ThrownDie[] =
        e.result.kind === "d20"
          ? e.result.roll.rolls.map((value) => ({ sides: 20, value }))
          : e.result.roll.terms.flatMap((t) =>
              t.dice.map((d) => ({ sides: d.sides, value: d.value })),
            );
      void playDice(dice).then(() => setEvents([...log.all()]));
      return full;
    },
    [log],
  );

  const api = useMemo<DiceApi>(() => {
    const latest = [...events].reverse().find((e): e is RollEvent => e.type === "roll") ?? null;
    return {
      log: events,
      latest,
      mode,
      setMode,
      rollTest: (label, modifier, actor = "player", opts) => {
        const r = rollD20({
          modifier,
          mode,
          ...(opts?.critRange ? { critRange: opts.critRange } : {}),
        });
        setMode("normal");
        return push({ type: "roll", actor, label, result: { kind: "d20", roll: r } });
      },
      rollDice: (label, notation, actor = "player") =>
        push({ type: "roll", actor, label, result: { kind: "dice", roll: roll(notation) } }),
      clear: () => {
        const fresh = new EventLog<GameEvent>();
        setLog(fresh);
        setEvents([]);
      },
    };
  }, [events, mode, push]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useDice(): DiceApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDice outside DiceProvider");
  return v;
}
