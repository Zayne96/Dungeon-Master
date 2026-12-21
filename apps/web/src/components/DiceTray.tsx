import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { formatModifier, type RollEvent, type RollMode } from "@dnd/rules-engine";
import { useDice } from "../state/dice";
import { Die } from "./Die";

export function RollFaces({ e, size = 52 }: { e: RollEvent; size?: number }) {
  if (e.result.kind === "d20") {
    const r = e.result.roll;
    return (
      <div style={{ display: "flex", gap: 6 }}>
        {r.rolls.map((v, i) => {
          const kept = r.rolls.length === 1 || (v === r.natural && r.rolls.indexOf(v) === i);
          const tone = v === 20 ? "crit" : v === 1 ? "fumble" : "ivory";
          return (
            <Die
              key={i}
              sides={20}
              value={v}
              size={size}
              dropped={!kept}
              tone={tone}
              rollKey={`${e.id}-${i}`}
              delay={i * 0.08}
            />
          );
        })}
      </div>
    );
  }
  const dice = e.result.roll.terms.flatMap((t) => t.dice);
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxWidth: 260 }}>
      {dice.map((d, i) => (
        <Die
          key={i}
          sides={d.sides}
          value={d.value}
          size={Math.max(34, size - dice.length * 3)}
          dropped={!d.kept}
          rollKey={`${e.id}-${i}`}
          delay={i * 0.06}
        />
      ))}
    </div>
  );
}

export function describeRoll(e: RollEvent): { total: number; detail: string; verdict?: string } {
  if (e.result.kind === "d20") {
    const r = e.result.roll;
    const verdict =
      r.natural === 20 ? "Natural twenty!" : r.natural === 1 ? "A natural one…" : undefined;
    const modeText = r.mode === "normal" ? "" : ` (${r.mode})`;
    return {
      total: r.total,
      detail: `d20 ${r.natural} ${formatModifier(r.modifier)}${modeText}`,
      ...(verdict ? { verdict } : {}),
    };
  }
  const r = e.result.roll;
  return { total: r.total, detail: r.notation };
}

const MODES: { id: RollMode; label: string }[] = [
  { id: "disadvantage", label: "Disadv." },
  { id: "normal", label: "Normal" },
  { id: "advantage", label: "Adv." },
];

export function DiceTray() {
  const { latest, log, mode, setMode, rollDice } = useDice();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(
    () => window.matchMedia?.("(max-width: 700px)").matches ?? false,
  );
  const [shownId, setShownId] = useState<string | null>(null);
  // Show each new roll, then let it fade after a few seconds so it doesn't cover the sheet.
  useEffect(() => {
    if (!latest) return;
    setShownId(latest.id);
    const t = window.setTimeout(() => setShownId(null), 6000);
    return () => window.clearTimeout(t);
  }, [latest]);
  const visible = latest && shownId === latest.id ? latest : null;
  const rolls = log
    .filter((e): e is RollEvent => e.type === "roll")
    .slice()
    .reverse();

  return (
    <aside
      aria-label="Dice tray"
      className="dice-tray"
      style={{
        position: "fixed",
        right: "max(1rem, env(safe-area-inset-right))",
        bottom: "max(1rem, env(safe-area-inset-bottom))",
        zIndex: 60,
        width: "min(340px, calc(100vw - 2rem))",
      }}
    >
      <AnimatePresence mode="popLayout">
        {visible && latest && (
          <motion.div
            key={latest.id}
            onClick={() => setShownId(null)}
            title="Dismiss"
            className="leather-panel"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            style={{
              padding: "0.9rem 1rem",
              marginBottom: "0.6rem",
              border: "1px solid rgba(201,154,59,0.35)",
            }}
            aria-live="polite"
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div>
                <div
                  className="small-caps"
                  style={{
                    color: "var(--gold-300)",
                    fontFamily: "var(--font-display)",
                    fontSize: "0.75rem",
                  }}
                >
                  {latest.label}
                </div>
                <div
                  className="display gilt"
                  style={{ fontSize: "2.4rem", margin: 0, lineHeight: 1 }}
                >
                  {describeRoll(latest).total}
                </div>
                <div style={{ fontSize: "0.8rem", opacity: 0.75 }}>
                  {describeRoll(latest).detail}
                </div>
                {describeRoll(latest).verdict && (
                  <div
                    style={{
                      fontFamily: "var(--font-flavour)",
                      fontStyle: "italic",
                      color:
                        latest.result.kind === "d20" && latest.result.roll.natural === 20
                          ? "var(--gold-300)"
                          : "#e07a6a",
                    }}
                  >
                    {describeRoll(latest).verdict}
                  </div>
                )}
              </div>
              <RollFaces e={latest} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {collapsed ? (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            className="btn small"
            onClick={() => setCollapsed(false)}
            aria-label="Open dice tray"
            style={{ padding: "0.5em 0.8em" }}
          >
            Dice
          </button>
        </div>
      ) : (
        <div
          className="leather-panel"
          style={{
            padding: "0.6rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.5rem",
            border: "1px solid rgba(201,154,59,0.35)",
          }}
        >
          <div
            style={{ display: "flex", gap: 4, justifyContent: "space-between", flexWrap: "wrap" }}
          >
            {[4, 6, 8, 10, 12, 20, 100].map((s) => (
              <button
                key={s}
                className="btn small ghost"
                style={{ padding: "0.4em 0.5em", minWidth: 40 }}
                onClick={() => rollDice(`d${s}`, `1d${s}`)}
                aria-label={`Roll a d${s}`}
              >
                d{s}
              </button>
            ))}
          </div>
          <div
            style={{ display: "flex", gap: 4, alignItems: "center" }}
            role="radiogroup"
            aria-label="Next d20 roll"
          >
            {MODES.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={mode === m.id}
                className={`btn small ${mode === m.id ? "primary" : "ghost"}`}
                style={{ flex: 1, padding: "0.4em 0.3em" }}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
            <button
              className="btn small ghost"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              style={{ padding: "0.4em 0.6em" }}
            >
              Log
            </button>
            <button
              className="btn small ghost"
              onClick={() => setCollapsed(true)}
              aria-label="Hide dice tray"
              style={{ padding: "0.4em 0.6em" }}
            >
              ×
            </button>
          </div>
          <AnimatePresence>
            {open && (
              <motion.ol
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                style={{
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                  maxHeight: 220,
                  overflowY: "auto",
                  fontSize: "0.85rem",
                }}
              >
                {rolls.length === 0 && (
                  <li className="muted">No rolls yet. Click any number on a sheet to roll it.</li>
                )}
                {rolls.map((e) => {
                  const d = describeRoll(e);
                  return (
                    <li
                      key={e.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "0.25rem 0",
                        borderBottom: "1px solid rgba(201,154,59,0.15)",
                      }}
                    >
                      <span>
                        {e.label} <span className="muted">· {d.detail}</span>
                      </span>
                      <strong style={{ color: "var(--gold-300)" }}>{d.total}</strong>
                    </li>
                  );
                })}
              </motion.ol>
            )}
          </AnimatePresence>
        </div>
      )}
    </aside>
  );
}
