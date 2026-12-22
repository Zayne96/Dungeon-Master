import { useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ABILITIES,
  ABILITY_NAMES,
  SKILLS,
  SKILL_NAMES,
  SKILL_ABILITY,
  POINT_BUY_BUDGET,
  abilityModifier,
  addScores,
  deriveSheet,
  formatModifier,
  pointBuySpent,
  rollAbilityScores,
  validateCharacter,
  type Ability,
  type Skill,
} from "@dnd/rules-engine";
import { Frame, Divider } from "../components/Frame";
import { InkReveal, useMotionOk } from "../components/Ink";
import { SIGILS, TOKEN_COLORS, Token, SigilGlyph, CLASS_SIGIL } from "../components/Sigil";
import { Die } from "../components/Die";
import { useRuleset, saveCharacter, newId } from "../state/stores";
import { navigate } from "../state/router";
import {
  ALIGNMENTS,
  assignSlot,
  baseScores,
  defaultToken,
  draftToCharacter,
  emptyDraft,
  suggestedPointBuy,
  suggestedSlots,
  type Draft,
  type Method,
  initialsOf,
} from "./creator-logic";

const STEPS = [
  "Origin",
  "Calling",
  "Abilities",
  "Past",
  "Skills",
  "Arms",
  "Identity",
  "Seal",
] as const;
type Step = (typeof STEPS)[number];

const INTRO: Record<Step, string> = {
  Origin: "Every tale begins with blood and birth. From what people do you hail?",
  Calling: "What path calls to you when the road grows dark?",
  Abilities: "Measure your strengths and your failings. The dice may decide, or you may.",
  Past: "Before the adventure, there was a life. What did you leave behind?",
  Skills: "What have the years taught your hands and mind?",
  Arms: "No one walks into the dark empty-handed. Choose your kit.",
  Identity: "A name to be sung, or cursed. And a likeness for the table.",
  Seal: "Read it over. Once sealed, your story begins.",
};

/** `join` is the room code of the table this hero is being made for, if any. */
export function Creator({ join }: { join?: string | undefined }) {
  const { ruleset } = useRuleset();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [sealing, setSealing] = useState(false);
  const motionOk = useMotionOk();
  const step = STEPS[stepIndex]!;
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const race = draft.raceId ? ruleset.races[draft.raceId] : undefined;
  const klass = draft.classId ? ruleset.classes[draft.classId] : undefined;
  const background = draft.backgroundId ? ruleset.backgrounds[draft.backgroundId] : undefined;

  const character = useMemo(() => draftToCharacter(draft, ruleset, "draft"), [draft, ruleset]);
  const sheet = useMemo(() => {
    try {
      return race && klass && background ? deriveSheet(character, ruleset) : null;
    } catch {
      return null;
    }
  }, [character, ruleset, race, klass, background]);

  const fixedSkills = new Set<Skill>([
    ...(background?.skillProficiencies ?? []),
    ...(race?.skillProficiencies ?? []),
  ]);
  const skillsNeeded = (klass?.skillChoices.count ?? 0) + (race?.skillChoices?.count ?? 0);

  const stepError = (s: Step): string | null => {
    switch (s) {
      case "Origin":
        return race ? null : "Choose an origin";
      case "Calling":
        return klass ? null : "Choose a calling";
      case "Abilities": {
        if (draft.method === "pointBuy" && pointBuySpent(draft.pointBuy) > POINT_BUY_BUDGET)
          return "Too many points spent";
        if (draft.method === "rolled" && !draft.rolledDetail) return "Roll your scores first";
        if (race?.abilityChoice) {
          const n = Object.values(draft.chosenAbilityBonuses).filter(Boolean).length;
          if (n !== race.abilityChoice.count)
            return `Choose ${race.abilityChoice.count} abilities to raise`;
        }
        return null;
      }
      case "Past":
        return background ? null : "Choose a background";
      case "Skills":
        return draft.chosenSkills.length === skillsNeeded
          ? null
          : `Choose ${skillsNeeded - draft.chosenSkills.length} more`;
      case "Arms":
        return null;
      case "Identity":
        return draft.name.trim() ? null : "Your hero needs a name";
      case "Seal": {
        const errs = validateCharacter(character, ruleset);
        return errs[0] ?? null;
      }
    }
  };
  const error = stepError(step);
  const furthest = STEPS.findIndex((s) => stepError(s) !== null);
  const canVisit = (i: number) => furthest === -1 || i <= furthest;

  const go = (i: number) => {
    setDirection(i > stepIndex ? 1 : -1);
    setStepIndex(i);
    window.scrollTo({ top: 0, behavior: motionOk ? "smooth" : "auto" });
  };

  const seal = () => {
    const id = newId();
    const c = draftToCharacter(draft, ruleset, id);
    if (validateCharacter(c, ruleset).length) return;
    setSealing(true);
    window.setTimeout(
      () => {
        saveCharacter(c);
        navigate(join ? { name: "join", code: join, hero: id } : { name: "sheet", id });
      },
      motionOk ? 1500 : 0,
    );
  };

  return (
    <div
      style={{
        display: "grid",
        gap: "1.5rem",
        gridTemplateColumns: "minmax(0, 1fr)",
        alignItems: "start",
      }}
      className="creator-grid"
    >
      <style>{`@media (min-width: 980px) { .creator-grid { grid-template-columns: minmax(0,1fr) 300px !important; } }`}</style>
      <div>
        <nav
          aria-label="Creation steps"
          style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: "1rem" }}
        >
          {STEPS.map((s, i) => (
            <button
              key={s}
              className={`btn small ${i === stepIndex ? "primary" : "ghost"}`}
              disabled={!canVisit(i)}
              aria-current={i === stepIndex ? "step" : undefined}
              onClick={() => go(i)}
            >
              <span aria-hidden="true">
                {["I", "II", "III", "IV", "V", "VI", "VII", "VIII"][i]}.
              </span>{" "}
              {s}
            </button>
          ))}
        </nav>

        <div style={{ perspective: 1600 }}>
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              custom={direction}
              initial={
                motionOk ? { rotateY: direction * 18, opacity: 0, x: direction * 40 } : false
              }
              animate={{ rotateY: 0, opacity: 1, x: 0 }}
              exit={
                motionOk
                  ? { rotateY: -direction * 18, opacity: 0, x: -direction * 40 }
                  : { opacity: 0 }
              }
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: direction > 0 ? "left center" : "right center" }}
            >
              <Frame>
                <h1
                  className="display"
                  style={{ color: "var(--blood)", fontSize: "clamp(1.6rem, 4vw, 2.3rem)" }}
                >
                  {step}
                </h1>
                <InkReveal text={INTRO[step]} className="flavour" />
                <Divider />
                {step === "Origin" && (
                  <ChoiceGrid
                    items={Object.values(ruleset.races)}
                    selected={draft.raceId}
                    onSelect={(id) =>
                      update({ raceId: id, chosenAbilityBonuses: {}, chosenSkills: [] })
                    }
                    tags={(r) => [
                      Object.entries(r.abilityBonuses)
                        .map(([a, v]) => `${a.toUpperCase()} +${v}`)
                        .join(" "),
                      r.abilityChoice
                        ? `+${r.abilityChoice.amount} ×${r.abilityChoice.count} choice`
                        : "",
                      `${r.speed} ft`,
                      r.darkvision ? "Darkvision" : "",
                    ]}
                    detail={(r) => (
                      <ul
                        style={{ margin: "0.5rem 0 0", paddingLeft: "1.1rem", fontSize: "0.88rem" }}
                      >
                        {r.traits.map((t) => (
                          <li key={t.name}>
                            <strong>{t.name}.</strong> {t.description}
                          </li>
                        ))}
                      </ul>
                    )}
                  />
                )}
                {step === "Calling" && (
                  <ChoiceGrid
                    items={Object.values(ruleset.classes)}
                    selected={draft.classId}
                    icon={(c) => (
                      <SigilGlyph
                        sigil={CLASS_SIGIL[c.id] ?? "star"}
                        size={34}
                        color="var(--blood)"
                      />
                    )}
                    onSelect={(id) => {
                      const k = ruleset.classes[id];
                      update({
                        classId: id,
                        chosenSkills: [],
                        kitId: k?.equipmentKits[0]?.id,
                        slots: suggestedSlots(draft.pool, k),
                        pointBuy: suggestedPointBuy(k),
                        token: {
                          ...(draft.token ?? defaultToken(id)),
                          sigil: CLASS_SIGIL[id] ?? "star",
                        },
                      });
                    }}
                    tags={(c) => [
                      `d${c.hitDie} hit die`,
                      c.primaryAbilities.map((a) => a.toUpperCase()).join("/"),
                      c.spellcasting ? "Spellcaster" : "",
                    ]}
                    detail={(c) => (
                      <ul
                        style={{ margin: "0.5rem 0 0", paddingLeft: "1.1rem", fontSize: "0.88rem" }}
                      >
                        {c.features
                          .filter((f) => f.level === 1)
                          .map((f) => (
                            <li key={f.name}>
                              <strong>{f.name}.</strong> {f.description}
                            </li>
                          ))}
                      </ul>
                    )}
                  />
                )}
                {step === "Abilities" && <AbilityStep draft={draft} update={update} />}
                {step === "Past" && (
                  <ChoiceGrid
                    items={Object.values(ruleset.backgrounds)}
                    selected={draft.backgroundId}
                    onSelect={(id) => {
                      const bg = ruleset.backgrounds[id];
                      update({
                        backgroundId: id,
                        chosenSkills: draft.chosenSkills.filter(
                          (s) => !bg?.skillProficiencies.includes(s),
                        ),
                      });
                    }}
                    tags={(b) => [
                      ...b.skillProficiencies.map((s) => SKILL_NAMES[s]),
                      b.source.pack === "srd-5.1" ? "SRD" : "Original",
                    ]}
                    detail={(b) => (
                      <p style={{ marginTop: "0.5rem", fontSize: "0.88rem" }}>
                        <strong>{b.feature.name}.</strong> {b.feature.description}
                      </p>
                    )}
                  />
                )}
                {step === "Skills" && klass && (
                  <SkillStep
                    draft={draft}
                    update={update}
                    pool={klass.skillChoices.from === "any" ? SKILLS : klass.skillChoices.from}
                    classCount={klass.skillChoices.count}
                    raceCount={race?.skillChoices?.count ?? 0}
                    fixed={fixedSkills}
                  />
                )}
                {step === "Arms" && klass && (
                  <div style={{ display: "grid", gap: "0.8rem" }}>
                    {klass.equipmentKits.map((k) => (
                      <button
                        key={k.id}
                        className="choice-card"
                        aria-pressed={draft.kitId === k.id}
                        onClick={() => update({ kitId: k.id })}
                      >
                        <h3>{k.label}</h3>
                        <div className="tagline">
                          {k.items.map((i) => (
                            <span className="tag" key={i.item}>
                              {(i.qty ?? 1) > 1 ? `${i.qty}× ` : ""}
                              {ruleset.items[i.item]?.name ?? i.item}
                            </span>
                          ))}
                        </div>
                      </button>
                    ))}
                    {background && (
                      <p className="flavour" style={{ margin: 0 }}>
                        From your past as {/^[aeiou]/i.test(background.name) ? "an" : "a"}{" "}
                        {background.name.toLowerCase()}:{" "}
                        {background.equipment
                          .map((i) => ruleset.items[i.item]?.name ?? i.item)
                          .join(", ")}
                        , and {background.gold} gold pieces.
                      </p>
                    )}
                  </div>
                )}
                {step === "Identity" && <IdentityStep draft={draft} update={update} />}
                {step === "Seal" && sheet && (
                  <div>
                    <p className="dropcap" style={{ fontSize: "1.1rem", lineHeight: 1.6 }}>
                      Here stands <strong>{draft.name || "a nameless hero"}</strong>,{" "}
                      {race?.name.toLowerCase()} {klass?.name.toLowerCase()}, once{" "}
                      {/^[aeiou]/i.test(background?.name ?? "") ? "an" : "a"}{" "}
                      {background?.name.toLowerCase()}. With {sheet.maxHp} hit points, an armour
                      class of {sheet.armorClass.value}, and a {draft.alignment.toLowerCase()}{" "}
                      heart, they step toward the unknown.
                    </p>
                    {sheet.warnings.map((w) => (
                      <p key={w} style={{ color: "var(--blood)" }}>
                        ⚠ {w}
                      </p>
                    ))}
                  </div>
                )}

                <Divider glyph="✦" />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "1rem",
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    className="btn ghost on-parchment"
                    disabled={stepIndex === 0}
                    onClick={() => go(stepIndex - 1)}
                  >
                    ← Back
                  </button>
                  <span
                    role="status"
                    className="flavour"
                    style={{ color: error ? "var(--blood)" : "var(--ok)" }}
                  >
                    {error ?? "Well chosen."}
                  </span>
                  {step === "Seal" ? (
                    <button
                      className="btn primary"
                      disabled={Boolean(error) || sealing}
                      onClick={seal}
                    >
                      Seal the pact
                    </button>
                  ) : (
                    <button
                      className="btn primary"
                      disabled={Boolean(error)}
                      onClick={() => go(stepIndex + 1)}
                    >
                      Onward →
                    </button>
                  )}
                </div>
              </Frame>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <PreviewPanel draft={draft} sheet={sheet} raceName={race?.name} className={klass?.name} />
      <AnimatePresence>{sealing && <WaxSeal />}</AnimatePresence>
    </div>
  );
}

function ChoiceGrid<T extends { id: string; name: string; summary: string }>({
  items,
  selected,
  onSelect,
  tags,
  detail,
  icon,
}: {
  items: T[];
  selected?: string;
  onSelect: (id: string) => void;
  tags: (t: T) => string[];
  detail?: (t: T) => ReactNode;
  icon?: (t: T) => ReactNode;
}) {
  const chosen = items.find((i) => i.id === selected);
  return (
    <>
      <div className="card-grid">
        {items.map((it) => (
          <button
            key={it.id}
            className="choice-card"
            aria-pressed={selected === it.id}
            onClick={() => onSelect(it.id)}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {icon?.(it)}
              <h3>{it.name}</h3>
            </div>
            <p className="flavour">{it.summary}</p>
            <div className="tagline">
              {tags(it)
                .filter(Boolean)
                .map((t) => (
                  <span className="tag" key={t}>
                    {t}
                  </span>
                ))}
            </div>
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait">
        {chosen && detail && (
          <motion.div
            key={chosen.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            style={{ marginTop: "1rem" }}
          >
            <h3 className="display" style={{ color: "var(--ink)", fontSize: "1.05rem" }}>
              {chosen.name}
            </h3>
            {detail(chosen)}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function AbilityStep({ draft, update }: { draft: Draft; update: (p: Partial<Draft>) => void }) {
  const { ruleset } = useRuleset();
  const race = draft.raceId ? ruleset.races[draft.raceId] : undefined;
  const klass = draft.classId ? ruleset.classes[draft.classId] : undefined;
  const base = baseScores(draft);
  const final = race ? addScores(base, race.abilityBonuses, draft.chosenAbilityBonuses) : base;
  const spent = draft.method === "pointBuy" ? pointBuySpent(draft.pointBuy) : 0;
  const [rollKey, setRollKey] = useState(0);

  const setMethod = (m: Method) => {
    if (m === "standard")
      update({
        method: m,
        pool: [15, 14, 13, 12, 10, 8],
        slots: suggestedSlots([15, 14, 13, 12, 10, 8], klass),
        rolledDetail: undefined,
      });
    else if (m === "pointBuy") update({ method: m, pointBuy: suggestedPointBuy(klass) });
    else update({ method: m, rolledDetail: undefined });
  };

  const doRoll = () => {
    const rolls = rollAbilityScores();
    const pool = rolls.map((r) => r.total);
    update({
      pool,
      slots: suggestedSlots(pool, klass),
      rolledDetail: rolls.map((r) => {
        const dice = r.terms[0]!.dice;
        return { faces: dice.map((d) => d.value), dropped: dice.findIndex((d) => !d.kept) };
      }),
    });
    setRollKey((k) => k + 1);
  };

  const toggleBonus = (a: Ability) => {
    if (!race?.abilityChoice) return;
    const cur = { ...draft.chosenAbilityBonuses };
    if (cur[a]) delete cur[a];
    else if (Object.values(cur).filter(Boolean).length < race.abilityChoice.count)
      cur[a] = race.abilityChoice.amount;
    update({ chosenAbilityBonuses: cur });
  };

  return (
    <div>
      <div
        role="tablist"
        style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: "1rem" }}
      >
        {(
          [
            ["standard", "Standard Array"],
            ["pointBuy", "Point Buy"],
            ["rolled", "Roll 4d6"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            role="tab"
            aria-selected={draft.method === m}
            className={`btn small ${draft.method === m ? "primary" : "ghost on-parchment"}`}
            onClick={() => setMethod(m)}
          >
            {label}
          </button>
        ))}
      </div>

      {draft.method === "pointBuy" && (
        <p className="flavour">
          Points spent:{" "}
          <strong style={{ color: spent > POINT_BUY_BUDGET ? "var(--blood)" : "var(--ink)" }}>
            {spent}
          </strong>{" "}
          of {POINT_BUY_BUDGET}
        </p>
      )}
      {draft.method === "rolled" && (
        <div style={{ marginBottom: "1rem" }}>
          <button className="btn" onClick={doRoll}>
            {draft.rolledDetail ? "Roll again" : "Cast the bones"}
          </button>
          {draft.rolledDetail && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", marginTop: "1rem" }}>
              {draft.rolledDetail.map((r, i) => (
                <div key={i} style={{ textAlign: "center" }}>
                  <div style={{ display: "flex", gap: 2 }}>
                    {r.faces.map((f, j) => (
                      <Die
                        key={j}
                        sides={6}
                        value={f}
                        size={32}
                        dropped={j === r.dropped}
                        rollKey={`${rollKey}-${i}-${j}`}
                        delay={i * 0.12 + j * 0.04}
                      />
                    ))}
                  </div>
                  <strong className="display" style={{ fontSize: "1.2rem" }}>
                    {draft.pool[i]}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
          gap: "0.8rem",
        }}
      >
        {ABILITIES.map((a) => {
          const racial = (race?.abilityBonuses[a] ?? 0) + (draft.chosenAbilityBonuses[a] ?? 0);
          const primary = klass?.primaryAbilities.includes(a);
          return (
            <div
              key={a}
              className="choice-card"
              style={{
                cursor: "default",
                textAlign: "center",
                boxShadow: primary ? "inset 0 0 0 2px var(--gold-500)" : undefined,
              }}
            >
              <div
                className="small-caps"
                style={{ fontFamily: "var(--font-display)", fontSize: "0.75rem" }}
              >
                {ABILITY_NAMES[a]}{" "}
                {primary && <span title="Primary ability for your class">★</span>}
              </div>
              {draft.method === "pointBuy" ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    margin: "0.3rem 0",
                  }}
                >
                  <button
                    className="btn small ghost on-parchment"
                    aria-label={`Lower ${ABILITY_NAMES[a]}`}
                    disabled={draft.pointBuy[a] <= 8}
                    onClick={() =>
                      update({ pointBuy: { ...draft.pointBuy, [a]: draft.pointBuy[a] - 1 } })
                    }
                  >
                    −
                  </button>
                  <strong style={{ fontSize: "1.3rem", minWidth: 28 }}>{draft.pointBuy[a]}</strong>
                  <button
                    className="btn small ghost on-parchment"
                    aria-label={`Raise ${ABILITY_NAMES[a]}`}
                    disabled={
                      draft.pointBuy[a] >= 15 ||
                      pointBuySpent({ ...draft.pointBuy, [a]: draft.pointBuy[a] + 1 }) >
                        POINT_BUY_BUDGET
                    }
                    onClick={() =>
                      update({ pointBuy: { ...draft.pointBuy, [a]: draft.pointBuy[a] + 1 } })
                    }
                  >
                    +
                  </button>
                </div>
              ) : (
                <select
                  className="ink-select"
                  aria-label={`${ABILITY_NAMES[a]} score`}
                  value={draft.slots[a]}
                  disabled={draft.method === "rolled" && !draft.rolledDetail}
                  onChange={(e) =>
                    update({ slots: assignSlot(draft.slots, a, Number(e.target.value)) })
                  }
                  style={{ fontSize: "1.3rem", textAlign: "center" }}
                >
                  {draft.pool.map((v, i) => (
                    <option key={i} value={i}>
                      {v}
                    </option>
                  ))}
                </select>
              )}
              <div style={{ fontSize: "0.82rem", minHeight: "1.2em" }} className="muted">
                {racial ? `${racial > 0 ? "+" : ""}${racial} racial` : " "}
              </div>
              <div
                className="display"
                style={{ fontSize: "1.6rem", margin: "0.1rem 0 0", color: "var(--blood)" }}
              >
                {formatModifier(abilityModifier(final[a]))}
              </div>
              <div style={{ fontSize: "0.8rem" }}>score {final[a]}</div>
              {race?.abilityChoice && !race.abilityChoice.exclude?.includes(a) && (
                <label
                  style={{
                    display: "flex",
                    gap: 4,
                    justifyContent: "center",
                    fontSize: "0.8rem",
                    marginTop: 4,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(draft.chosenAbilityBonuses[a])}
                    onChange={() => toggleBonus(a)}
                  />
                  +{race.abilityChoice.amount} from {race.name}
                </label>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SkillStep({
  draft,
  update,
  pool,
  classCount,
  raceCount,
  fixed,
}: {
  draft: Draft;
  update: (p: Partial<Draft>) => void;
  pool: readonly Skill[];
  classCount: number;
  raceCount: number;
  fixed: Set<Skill>;
}) {
  const needed = classCount + raceCount;
  const toggle = (s: Skill) => {
    const has = draft.chosenSkills.includes(s);
    if (has) update({ chosenSkills: draft.chosenSkills.filter((x) => x !== s) });
    else if (draft.chosenSkills.length < needed)
      update({ chosenSkills: [...draft.chosenSkills, s] });
  };
  const inPool = new Set(pool);
  const fromOutside = draft.chosenSkills.filter((s) => !inPool.has(s)).length;
  return (
    <div>
      <p className="flavour">
        Choose {classCount} from your calling
        {raceCount ? `, plus ${raceCount} of any kind from your origin` : ""}. Chosen{" "}
        {draft.chosenSkills.length} of {needed}.
      </p>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))",
          gap: "0.4rem 1rem",
        }}
      >
        {SKILLS.map((s) => {
          const isFixed = fixed.has(s);
          const checked = isFixed || draft.chosenSkills.includes(s);
          const allowed =
            inPool.has(s) ||
            (raceCount > 0 && (fromOutside < raceCount || draft.chosenSkills.includes(s)));
          return (
            <label
              key={s}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                opacity: isFixed || allowed ? 1 : 0.4,
              }}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={isFixed || !allowed}
                onChange={() => toggle(s)}
              />
              <span>
                {SKILL_NAMES[s]}{" "}
                <span className="muted" style={{ fontSize: "0.8em" }}>
                  ({SKILL_ABILITY[s].toUpperCase()})
                </span>
              </span>
              {isFixed && <span className="tag">known</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function IdentityStep({ draft, update }: { draft: Draft; update: (p: Partial<Draft>) => void }) {
  const token = draft.token ?? defaultToken(draft.classId);
  const setToken = (p: Partial<typeof token>) => update({ token: { ...token, ...p } });
  return (
    <div style={{ display: "grid", gap: "1.2rem" }}>
      <div
        style={{
          display: "grid",
          gap: "1rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        }}
      >
        <div className="field">
          <label htmlFor="name">Name</label>
          <input
            id="name"
            className="ink-input"
            value={draft.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder="Thalia Emberbrook"
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="alignment">Alignment</label>
          <select
            id="alignment"
            className="ink-select"
            value={draft.alignment}
            onChange={(e) => update({ alignment: e.target.value })}
          >
            {ALIGNMENTS.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <h3 className="display" style={{ fontSize: "1rem", color: "var(--ink)" }}>
          Your token
        </h3>
        <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap", alignItems: "center" }}>
          <Token style={token} size={120} initials={initialsOf(draft.name)} />
          <div style={{ display: "grid", gap: "0.6rem", flex: 1, minWidth: 220 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} aria-label="Sigil">
              {Object.entries(SIGILS).map(([id, s]) => (
                <button
                  key={id}
                  title={s.label}
                  aria-pressed={token.sigil === id}
                  className="choice-card"
                  style={{ padding: 6 }}
                  onClick={() => setToken({ sigil: id })}
                >
                  <SigilGlyph sigil={id} size={26} color="var(--ink)" />
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} aria-label="Field colour">
              {TOKEN_COLORS.map((c) => (
                <button
                  key={c}
                  aria-label={`Colour ${c}`}
                  aria-pressed={token.color === c}
                  onClick={() => setToken({ color: c })}
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    background: c,
                    border:
                      token.color === c ? "3px solid var(--gold-500)" : "2px solid rgba(0,0,0,0.3)",
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} aria-label="Rim">
              {(["gilded", "iron", "bone", "verdant"] as const).map((f) => (
                <button
                  key={f}
                  className={`btn small ${token.frame === f ? "primary" : "ghost on-parchment"}`}
                  onClick={() => setToken({ frame: f })}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gap: "1rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        }}
      >
        {(["appearance", "personality", "ideals", "bonds", "flaws", "backstory"] as const).map(
          (k) => (
            <div className="field" key={k}>
              <label htmlFor={k}>{k}</label>
              <textarea
                id={k}
                className="ink-textarea"
                value={draft.details[k] ?? ""}
                onChange={(e) => update({ details: { ...draft.details, [k]: e.target.value } })}
              />
            </div>
          ),
        )}
      </div>
    </div>
  );
}

function PreviewPanel({
  draft,
  sheet,
  raceName,
  className,
}: {
  draft: Draft;
  sheet: ReturnType<typeof deriveSheet> | null;
  raceName?: string;
  className?: string;
}) {
  return (
    <aside
      className="leather-panel"
      style={{
        padding: "1.2rem",
        position: "sticky",
        top: 80,
        border: "1px solid rgba(201,154,59,0.3)",
      }}
      aria-label="Hero preview"
    >
      <div style={{ display: "flex", justifyContent: "center" }}>
        <Token
          style={draft.token ?? defaultToken(draft.classId)}
          size={110}
          initials={initialsOf(draft.name)}
        />
      </div>
      <h2
        className="display gilt"
        style={{ textAlign: "center", fontSize: "1.3rem", marginTop: "0.6rem" }}
      >
        {draft.name || "Unnamed Hero"}
      </h2>
      <p
        style={{
          textAlign: "center",
          margin: 0,
          fontFamily: "var(--font-flavour)",
          fontStyle: "italic",
          opacity: 0.85,
        }}
      >
        {[raceName, className].filter(Boolean).join(" ") || "Fate undecided"}
      </p>
      {sheet && (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 8,
              marginTop: "1rem",
              textAlign: "center",
            }}
          >
            {[
              ["HP", sheet.maxHp],
              ["AC", sheet.armorClass.value],
              ["Speed", sheet.speed],
            ].map(([l, v]) => (
              <div
                key={l}
                style={{ background: "rgba(0,0,0,0.25)", borderRadius: 4, padding: "0.4rem" }}
              >
                <div className="small-caps" style={{ fontSize: "0.7rem", opacity: 0.7 }}>
                  {l}
                </div>
                <div className="display gilt" style={{ fontSize: "1.4rem", margin: 0 }}>
                  {v}
                </div>
              </div>
            ))}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(6, 1fr)",
              gap: 4,
              marginTop: 8,
              textAlign: "center",
              fontSize: "0.75rem",
            }}
          >
            {ABILITIES.map((a) => (
              <div key={a}>
                <div style={{ opacity: 0.6 }}>{a.toUpperCase()}</div>
                <strong>{formatModifier(sheet.modifiers[a])}</strong>
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

function WaxSeal() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(10,5,3,0.75)",
        display: "grid",
        placeItems: "center",
        zIndex: 100,
      }}
      role="status"
      aria-label="Sealing your character"
    >
      <motion.svg
        width="200"
        height="200"
        viewBox="0 0 100 100"
        initial={{ scale: 3, opacity: 0, rotate: -20 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 16 }}
      >
        <defs>
          <radialGradient id="wax" cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor="#d2402f" />
            <stop offset="0.6" stopColor="#8c1c13" />
            <stop offset="1" stopColor="#4a0d08" />
          </radialGradient>
        </defs>
        <path
          d="M50 4c8 0 10 5 17 7s12 0 15 7-1 11 2 17 9 9 7 16-8 7-10 14 2 12-4 16-12-1-18 2-9 9-16 9-10-6-16-9-13 2-18-2-1-10-4-16-9-8-10-14 5-10 7-16-3-11 2-17 10-3 15-7 9-7 17-7z"
          fill="url(#wax)"
        />
        <circle cx="50" cy="50" r="30" fill="none" stroke="#5a0f0a" strokeWidth="2" />
        <circle
          cx="50"
          cy="50"
          r="26"
          fill="none"
          stroke="#e07060"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
        <text
          x="50"
          y="60"
          textAnchor="middle"
          fontFamily="Cormorant SC, serif"
          fontSize="26"
          fontWeight="700"
          fill="#5a0f0a"
        >
          D
        </text>
      </motion.svg>
    </motion.div>
  );
}
