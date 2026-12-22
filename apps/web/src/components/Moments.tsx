/**
 * The beats a table feels together: arriving somewhere new, steel being
 * drawn, a fight won or lost, a tale finished. Each takes the screen for a
 * breath, then gives it back. A tap skips it.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { CampaignState } from "@dnd/rules-engine";
import { pace } from "../state/stores";
import { Icon } from "./Icon";

interface Moment {
  key: string;
  kind: "place" | "fight" | "won" | "lost" | "end";
  title: string;
  sub?: string;
}
const plain = (t: string) => t.replace(/^[A-Z]{1,2}\d{1,2}[a-z]?[.:]\s*/, "");

/** What just happened between two looks at the story, if it deserves a moment. */
export function momentBetween(was: CampaignState | null, now: CampaignState): Moment | null {
  const n = now.eventCount;
  const alive = Object.values(now.party).some((p) => p.hp.current > 0);
  if (!was || (now.scene && was.scene?.title !== now.scene.title))
    return now.scene
      ? { key: `place${n}`, kind: "place", title: plain(now.scene.title), sub: now.name }
      : null;
  const done = (s: CampaignState) =>
    Object.values(s.quests).filter((q) => q.status === "completed").length;
  if (now.combat && !was.combat) {
    const foes = Object.values(now.monsters).filter((m) => m.hp.current > 0);
    const names = [...new Set(foes.map((m) => m.name.replace(/ \d+$/, "")))].join(" and ");
    return { key: `fight${n}`, kind: "fight", title: "Roll for initiative", sub: names };
  }
  if (was.combat && !now.combat)
    return alive
      ? { key: `won${n}`, kind: "won", title: "Victory", sub: "The last of them falls" }
      : { key: `lost${n}`, kind: "lost", title: "Darkness", sub: "The party has fallen" };
  if (done(now) > done(was)) {
    const q = Object.values(now.quests).filter((x) => x.status === "completed");
    return { key: `end${n}`, kind: "end", title: "Quest complete", sub: q.at(-1)!.title };
  }
  return null;
}

const HOLD = { place: 2300, fight: 1500, won: 1900, lost: 2600, end: 3200 };

export function Moments({
  state,
  quiet = false,
  onBusy,
}: {
  state: CampaignState;
  quiet?: boolean;
  /** Told while a moment has the screen, so nothing else opens over it. */
  onBusy?: (busy: boolean) => void;
}) {
  const was = useRef<CampaignState | null>(null);
  const [line, setLine] = useState<Moment[]>([]);
  useEffect(() => {
    if (!state.eventCount) return;
    const m = momentBetween(was.current, state);
    was.current = state;
    if (m && pace() < 10) setLine((q) => [...q.slice(-1), m]);
  }, [state]);
  const now = line[0];
  const busy = Boolean(now);
  useEffect(() => onBusy?.(busy), [busy, onBusy]);
  const next = () => setLine((q) => q.slice(1));
  useEffect(() => {
    if (!now) return;
    const t = setTimeout(next, HOLD[now.kind] / pace());
    return () => clearTimeout(t);
  }, [now]);
  const k = 1 / pace();
  return (
    <AnimatePresence mode="wait">
      {now && !quiet && (
        <motion.div
          key={now.key}
          className={`moment ${now.kind}`}
          initial={{ opacity: now.kind === "place" ? 1 : 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: (now.kind === "place" ? 0.7 : 0.25) * k }}
          onClick={next}
        >
          <motion.div
            className="moment-in"
            initial={now.kind === "fight" ? { scale: 1.7, opacity: 0 } : { y: 14, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={
              now.kind === "fight"
                ? { type: "spring", stiffness: 380, damping: 19 }
                : { duration: 0.8 * k, delay: 0.15 * k }
            }
          >
            {now.kind === "fight" && <Icon name="sword" size={46} />}
            {now.sub && now.kind === "place" && <div className="moment-sub">{now.sub}</div>}
            <h2 className="display">{now.title}</h2>
            <span className="moment-rule" aria-hidden="true">
              ❖
            </span>
            {now.sub && now.kind !== "place" && <div className="moment-sub">{now.sub}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
