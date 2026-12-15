import { chapelSeat } from "../state/stores";
import { useState } from "react";
import { motion } from "motion/react";
import {
  ABILITIES,
  ABILITY_NAMES,
  SKILLS,
  SKILL_NAMES,
  deriveSheet,
  formatModifier,
  critNotation,
  type Character,
  type CharacterSheet,
} from "@dnd/rules-engine";
import { Frame, Divider } from "../components/Frame";
import { Token } from "../components/Sigil";
import { useDice } from "../state/dice";
import { characterStore, saveCharacter, deleteCharacter, useRuleset } from "../state/stores";
import { navigate } from "../state/router";
import { initialsOf } from "./Creator";
import { defaultToken } from "./creator-logic";

export function Sheet({ id }: { id: string }) {
  const characters = characterStore.use();
  const { ruleset } = useRuleset();
  const c = characters.find((x) => x.id === id);
  if (!c) {
    return (
      <Frame>
        <h1 className="display">This page is blank</h1>
        <p className="flavour">No hero by that name is written in the tome.</p>
        <a className="btn" href="#/">
          Return
        </a>
      </Frame>
    );
  }
  let sheet: CharacterSheet;
  try {
    sheet = deriveSheet(c, ruleset);
  } catch (e) {
    return (
      <Frame>
        <h1 className="display">The ink has run</h1>
        <p>{(e as Error).message}. A content pack this hero relies on may have been removed.</p>
      </Frame>
    );
  }
  return <SheetView c={c} s={sheet} />;
}

function Stat({
  label,
  value,
  onRoll,
  sub,
}: {
  label: string;
  value: string | number;
  onRoll?: () => void;
  sub?: string;
}) {
  const Comp = onRoll ? "button" : "div";
  return (
    <Comp
      onClick={onRoll}
      className="choice-card"
      style={{
        textAlign: "center",
        padding: "0.6rem 0.4rem",
        cursor: onRoll ? "pointer" : "default",
      }}
      aria-label={onRoll ? `Roll ${label} ${value}` : undefined}
    >
      <div
        className="small-caps"
        style={{ fontFamily: "var(--font-display)", fontSize: "0.66rem", color: "var(--ink-soft)" }}
      >
        {label}
      </div>
      <div className="display" style={{ fontSize: "1.7rem", margin: 0, color: "var(--blood)" }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: "0.72rem", color: "var(--ink-faded)" }}>{sub}</div>}
    </Comp>
  );
}

function SheetView({ c, s }: { c: Character; s: CharacterSheet }) {
  const { ruleset } = useRuleset();
  const { rollTest, rollDice } = useDice();
  const [lastCrit, setLastCrit] = useState<string | null>(null);
  const hp = c.hp ?? { current: s.maxHp, temp: 0 };
  const setHp = (next: { current: number; temp: number }) =>
    saveCharacter({
      ...c,
      hp: { current: Math.max(0, Math.min(s.maxHp, next.current)), temp: Math.max(0, next.temp) },
    });
  const [delta, setDelta] = useState(5);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const actor = c.id;
  const critRange = c.subclassId === "champion" && c.level >= 3 ? 19 : 20;

  const setEquipped = (idx: number, equipped: boolean) => {
    const item = ruleset.items[c.equipment[idx]!.item];
    const equipment = c.equipment.map((e, i) => {
      if (i === idx) return { ...e, equipped };
      // Only one body armour and one shield at a time.
      const other = ruleset.items[e.item];
      if (
        equipped &&
        item?.type === "armor" &&
        other?.type === "armor" &&
        (item.category === "shield") === (other.category === "shield")
      )
        return { ...e, equipped: false };
      return e;
    });
    saveCharacter({ ...c, equipment });
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(c, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${c.name.replace(/\W+/g, "-").toLowerCase() || "hero"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const hpPct = Math.max(0, Math.min(1, hp.current / s.maxHp));

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      style={{ display: "grid", gap: "1.5rem" }}
    >
      <Frame>
        <header style={{ display: "flex", gap: "1.4rem", alignItems: "center", flexWrap: "wrap" }}>
          <Token
            style={c.token ?? defaultToken(c.classId)}
            size={120}
            initials={initialsOf(c.name)}
          />
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1
              className="display"
              style={{
                fontSize: "clamp(1.8rem, 5vw, 2.8rem)",
                color: "var(--ink)",
                marginBottom: "0.1em",
              }}
            >
              {c.name}
            </h1>
            <p className="flavour" style={{ margin: 0, fontSize: "1.15rem" }}>
              Level {c.level} {s.race.name} {s.class.name} · {s.background.name} · {c.alignment}
            </p>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <label className="field" style={{ minWidth: 90 }}>
              <span className="small-caps" style={{ fontSize: "0.7rem" }}>
                Level
              </span>
              <select
                className="ink-select"
                value={c.level}
                onChange={(e) =>
                  saveCharacter({ ...c, level: Number(e.target.value), hp: undefined })
                }
              >
                {Array.from({ length: 20 }, (_, i) => i + 1).map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <button
              className="btn primary small"
              onClick={() => {
                chapelSeat.set(c.id);
                navigate({ name: "chapel" });
              }}
            >
              Play chapter
            </button>
            <button className="btn small ghost on-parchment" onClick={exportJson}>
              Export
            </button>
            <button
              className={`btn small ${confirmDelete ? "primary" : "ghost on-parchment"}`}
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true);
                deleteCharacter(c.id);
                navigate({ name: "home" });
              }}
              onBlur={() => setConfirmDelete(false)}
            >
              {confirmDelete ? "Strike from the tome?" : "Delete"}
            </button>
          </div>
        </header>
        {s.warnings.length > 0 && (
          <div style={{ marginTop: "1rem", color: "var(--blood)" }}>
            {s.warnings.map((w) => (
              <p key={w} style={{ margin: "0.2rem 0" }}>
                ⚠ {w}
              </p>
            ))}
          </div>
        )}
        <Divider />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
            gap: "0.7rem",
          }}
        >
          <Stat label="Armour Class" value={s.armorClass.value} sub={s.armorClass.breakdown} />
          <Stat
            label="Initiative"
            value={formatModifier(s.initiative)}
            onRoll={() => rollTest(`${c.name}: Initiative`, s.initiative, actor)}
          />
          <Stat label="Speed" value={`${s.speed} ft`} />
          <Stat label="Proficiency" value={formatModifier(s.proficiencyBonus)} />
          <Stat label="Passive Perception" value={s.passivePerception} />
          <Stat
            label="Hit Dice"
            value={s.hitDice}
            onRoll={() =>
              rollDice(
                `${c.name}: Hit Die`,
                `1d${s.class.hitDie}${s.modifiers.con ? formatModifier(s.modifiers.con) : ""}`,
                actor,
              )
            }
          />
        </div>

        <div style={{ marginTop: "1.2rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span className="display" style={{ fontSize: "0.9rem", color: "var(--ink)" }}>
              Hit Points
            </span>
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "1.3rem",
                color: "var(--blood)",
              }}
            >
              {hp.current} / {s.maxHp}{" "}
              {hp.temp > 0 && <span style={{ color: "var(--arcane)" }}>+{hp.temp}</span>}
            </span>
          </div>
          <div
            style={{
              height: 14,
              borderRadius: 7,
              background: "rgba(43,26,16,0.2)",
              overflow: "hidden",
              boxShadow: "inset 0 1px 3px rgba(0,0,0,0.4)",
            }}
          >
            <motion.div
              animate={{ width: `${hpPct * 100}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 20 }}
              style={{
                height: "100%",
                background:
                  hpPct > 0.5
                    ? "linear-gradient(90deg,#5a0f0a,#8c1c13)"
                    : hpPct > 0.2
                      ? "linear-gradient(90deg,#7a3a0a,#b8741a)"
                      : "linear-gradient(90deg,#3a0505,#c0392b)",
              }}
            />
          </div>
          <div
            style={{
              display: "flex",
              gap: 6,
              alignItems: "center",
              marginTop: 8,
              flexWrap: "wrap",
            }}
          >
            <input
              type="number"
              min={1}
              value={delta}
              onChange={(e) => setDelta(Math.max(1, Number(e.target.value) || 1))}
              className="ink-input"
              style={{ width: 70 }}
              aria-label="Amount"
            />
            <button
              className="btn small"
              onClick={() => {
                const absorbed = Math.min(hp.temp, delta);
                setHp({ temp: hp.temp - absorbed, current: hp.current - (delta - absorbed) });
              }}
            >
              Damage
            </button>
            <button
              className="btn small"
              style={{ background: "linear-gradient(180deg,#2f6f3e,#1d4527)" }}
              onClick={() => setHp({ ...hp, current: hp.current + delta })}
            >
              Heal
            </button>
            <button
              className="btn small ghost on-parchment"
              onClick={() => setHp({ ...hp, temp: Math.max(hp.temp, delta) })}
            >
              Temp HP
            </button>
            <button
              className="btn small ghost on-parchment"
              onClick={() => setHp({ current: s.maxHp, temp: 0 })}
            >
              Long rest
            </button>
          </div>
        </div>
      </Frame>

      <div
        style={{
          display: "grid",
          gap: "1.5rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
          alignItems: "start",
        }}
      >
        <Frame>
          <h2 className="display" style={{ fontSize: "1.1rem", color: "var(--ink)" }}>
            Abilities & Saves
          </h2>
          <p className="flavour" style={{ marginTop: 0, fontSize: "0.9rem" }}>
            Touch a number to roll it.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.6rem" }}>
            {ABILITIES.map((a) => (
              <div key={a} style={{ display: "grid", gap: 4 }}>
                <Stat
                  label={ABILITY_NAMES[a]}
                  value={formatModifier(s.modifiers[a])}
                  sub={`${s.scores[a]}`}
                  onRoll={() =>
                    rollTest(`${c.name}: ${ABILITY_NAMES[a]} check`, s.modifiers[a], actor)
                  }
                />
                <button
                  className="btn small ghost on-parchment"
                  style={{ padding: "0.3em", fontWeight: s.savingThrows[a].proficient ? 700 : 400 }}
                  onClick={() =>
                    rollTest(
                      `${c.name}: ${ABILITY_NAMES[a]} save`,
                      s.savingThrows[a].modifier,
                      actor,
                    )
                  }
                >
                  {s.savingThrows[a].proficient ? "◆" : "◇"} Save{" "}
                  {formatModifier(s.savingThrows[a].modifier)}
                </button>
              </div>
            ))}
          </div>
          {s.spellcasting && (
            <>
              <Divider glyph="✧" />
              <h3 className="display" style={{ fontSize: "1rem", color: "var(--ink)" }}>
                Spellcasting
              </h3>
              <div
                style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.6rem" }}
              >
                <Stat label="Ability" value={s.spellcasting.ability.toUpperCase()} />
                <Stat label="Save DC" value={s.spellcasting.saveDc} />
                <Stat
                  label="Spell Attack"
                  value={formatModifier(s.spellcasting.attackBonus)}
                  onRoll={() =>
                    rollTest(`${c.name}: Spell attack`, s.spellcasting!.attackBonus, actor)
                  }
                />
              </div>
              <p className="flavour" style={{ fontSize: "0.85rem" }}>
                Spell lists and slots arrive with the spellbook in the next milestone.
              </p>
            </>
          )}
        </Frame>

        <Frame>
          <h2 className="display" style={{ fontSize: "1.1rem", color: "var(--ink)" }}>
            Skills
          </h2>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              columns: "2 180px",
              columnGap: "1.2rem",
            }}
          >
            {SKILLS.map((sk) => {
              const v = s.skills[sk];
              return (
                <li key={sk} style={{ breakInside: "avoid" }}>
                  <button
                    onClick={() => rollTest(`${c.name}: ${SKILL_NAMES[sk]}`, v.modifier, actor)}
                    style={{
                      all: "unset",
                      cursor: "pointer",
                      display: "flex",
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "0.22rem 0.1rem",
                      borderBottom: "1px dotted rgba(90,64,48,0.35)",
                    }}
                    aria-label={`Roll ${SKILL_NAMES[sk]} ${formatModifier(v.modifier)}`}
                  >
                    <span>
                      <span
                        aria-hidden="true"
                        style={{ color: v.proficient ? "var(--blood)" : "var(--ink-faded)" }}
                      >
                        {v.proficient ? "◆" : "◇"}
                      </span>{" "}
                      {SKILL_NAMES[sk]}{" "}
                      <span style={{ fontSize: "0.75em", color: "var(--ink-faded)" }}>
                        {v.ability.toUpperCase()}
                      </span>
                    </span>
                    <strong>{formatModifier(v.modifier)}</strong>
                  </button>
                </li>
              );
            })}
          </ul>
        </Frame>

        <Frame>
          <h2 className="display" style={{ fontSize: "1.1rem", color: "var(--ink)" }}>
            Attacks
          </h2>
          {s.attacks.length === 0 && (
            <p className="flavour">
              Bare hands only. Unarmed strike:{" "}
              {formatModifier(s.modifiers.str + s.proficiencyBonus)} to hit,{" "}
              {Math.max(1, 1 + s.modifiers.str)} bludgeoning.
            </p>
          )}
          <div style={{ display: "grid", gap: "0.6rem" }}>
            {s.attacks.map((a) => (
              <div key={a.itemId} className="choice-card" style={{ cursor: "default" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    alignItems: "baseline",
                  }}
                >
                  <h3 style={{ margin: 0 }}>{a.name}</h3>
                  <span className="muted" style={{ fontSize: "0.8rem" }}>
                    {a.range}
                    {a.proficient ? "" : " · not proficient"}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                  <button
                    className="btn small"
                    onClick={() => {
                      const e = rollTest(`${c.name}: ${a.name} attack`, a.attackBonus, actor, {
                        critRange,
                      });
                      setLastCrit(
                        e.result.kind === "d20" && e.result.roll.isCritical ? a.itemId : null,
                      );
                    }}
                  >
                    {formatModifier(a.attackBonus)} to hit
                  </button>
                  <button
                    className="btn small primary"
                    onClick={() => {
                      const crit = lastCrit === a.itemId;
                      rollDice(
                        `${c.name}: ${a.name} damage${crit ? " (critical!)" : ""}`,
                        crit ? critNotation(a.damage) : a.damage,
                        actor,
                      );
                      setLastCrit(null);
                    }}
                  >
                    {lastCrit === a.itemId ? critNotation(a.damage) : a.damage} {a.damageType}
                  </button>
                  {a.versatileDamage && (
                    <button
                      className="btn small ghost on-parchment"
                      onClick={() =>
                        rollDice(`${c.name}: ${a.name} (two hands)`, a.versatileDamage!, actor)
                      }
                    >
                      {a.versatileDamage} two-handed
                    </button>
                  )}
                </div>
                {a.properties.length > 0 && (
                  <div className="tagline">
                    {a.properties.map((p) => (
                      <span key={p} className="tag">
                        {p}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Frame>

        <Frame>
          <h2 className="display" style={{ fontSize: "1.1rem", color: "var(--ink)" }}>
            Inventory
          </h2>
          <p style={{ marginTop: 0 }}>
            <strong>{c.gold}</strong> gold pieces
          </p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {c.equipment.map((e, i) => {
              const item = ruleset.items[e.item];
              const equippable = item?.type === "armor" || item?.type === "weapon";
              return (
                <li
                  key={`${e.item}-${i}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.25rem 0",
                    borderBottom: "1px dotted rgba(90,64,48,0.35)",
                  }}
                >
                  <span title={item?.description}>
                    {e.qty > 1 ? `${e.qty}× ` : ""}
                    {item?.name ?? e.item}
                  </span>
                  {equippable && (
                    <label
                      style={{ fontSize: "0.85rem", display: "flex", gap: 4, alignItems: "center" }}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(e.equipped)}
                        onChange={(ev) => setEquipped(i, ev.target.checked)}
                      />{" "}
                      equipped
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          <Divider glyph="✦" />
          <h3 className="display" style={{ fontSize: "0.95rem", color: "var(--ink)" }}>
            Proficiencies
          </h3>
          <p style={{ fontSize: "0.9rem", margin: "0.2rem 0" }}>
            <strong>Armour:</strong> {s.proficiencies.armor.join(", ") || "None"}
          </p>
          <p style={{ fontSize: "0.9rem", margin: "0.2rem 0" }}>
            <strong>Weapons:</strong> {s.proficiencies.weapons.join(", ")}
          </p>
          {s.proficiencies.tools.length > 0 && (
            <p style={{ fontSize: "0.9rem", margin: "0.2rem 0" }}>
              <strong>Tools:</strong> {s.proficiencies.tools.join(", ")}
            </p>
          )}
          <p style={{ fontSize: "0.9rem", margin: "0.2rem 0" }}>
            <strong>Languages:</strong> {s.proficiencies.languages.join(", ")}
            {(s.race.extraLanguages ?? 0) + (s.background.extraLanguages ?? 0) > 0
              ? ` + ${(s.race.extraLanguages ?? 0) + (s.background.extraLanguages ?? 0)} of your choice`
              : ""}
          </p>
        </Frame>
      </div>

      <Frame>
        <h2 className="display" style={{ fontSize: "1.1rem", color: "var(--ink)" }}>
          Features & Traits
        </h2>
        <div style={{ columns: "2 300px", columnGap: "2rem" }}>
          {s.features.map((f, i) => (
            <details
              key={`${f.name}-${i}`}
              style={{ breakInside: "avoid", marginBottom: "0.5rem" }}
            >
              <summary
                style={{ cursor: "pointer", fontFamily: "var(--font-display)", fontSize: "0.9rem" }}
              >
                {f.name}{" "}
                <span
                  className="muted"
                  style={{ fontSize: "0.75rem", fontFamily: "var(--font-body)" }}
                >
                  · {"origin" in f ? f.origin : s.class.name}
                  {"level" in f && f.level ? `, level ${f.level}` : ""}
                </span>
              </summary>
              <p style={{ margin: "0.3rem 0 0.6rem 1rem", fontSize: "0.95rem" }}>{f.description}</p>
            </details>
          ))}
        </div>
        {c.details && Object.values(c.details).some(Boolean) && (
          <>
            <Divider />
            <div
              style={{
                display: "grid",
                gap: "1rem",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              }}
            >
              {Object.entries(c.details)
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <h3
                      className="display"
                      style={{ fontSize: "0.85rem", color: "var(--ink-soft)" }}
                    >
                      {k}
                    </h3>
                    <p className="flavour" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                      {v}
                    </p>
                  </div>
                ))}
            </div>
          </>
        )}
      </Frame>
    </motion.div>
  );
}
