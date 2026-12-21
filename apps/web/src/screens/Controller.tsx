/**
 * The phone as a game controller: one screen, no page scrolling. Your hero at
 * the top, whose move it is, the Dungeon Master's latest words, and big
 * buttons for what you can do now. The TV carries the board and the voice.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { GameMap, Pt } from "@dnd/mapgen";
import {
  deriveSheet,
  type CampaignState,
  type Character,
  type CharacterSheet,
  type GameEvent,
  type Ruleset,
} from "@dnd/rules-engine";
import type { Waiting } from "@dnd/dm";
import { Board3D } from "../components/board3d/Board3D";
import { heroModel } from "../components/board3d/assets";
import { Icon } from "../components/Icon";
import { InkReveal } from "../components/Ink";
import { href } from "../state/router";
import { setController, type TableClient, type TableMeta } from "../state/tables";
import { useSpeechInput } from "../state/voice";
import { ReminderToggle, StoryLine } from "./Table";

type Tab = "act" | "map" | "sheet" | "kit" | "story";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "act", label: "Act", icon: "sword" },
  { id: "map", label: "Map", icon: "map" },
  { id: "sheet", label: "Sheet", icon: "scroll" },
  { id: "kit", label: "Kit", icon: "bag" },
  { id: "story", label: "Story", icon: "book" },
];

const portrait = (classId: string) =>
  new URL(`./portraits/${heroModel(classId)}.png`, document.baseURI).href;
const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " ");

export function Controller({
  meta,
  client,
  state: s,
  thinking,
  connected,
  events,
  heroes,
  ruleset,
  map,
  nameOf,
  stepsFor,
  waiting,
  suggestions,
}: {
  meta: TableMeta;
  client: TableClient;
  state: CampaignState;
  thinking: boolean;
  connected: boolean;
  events: GameEvent[];
  heroes: Character[];
  ruleset: Ruleset;
  map: GameMap | null;
  nameOf: (id: string) => string;
  stepsFor: (id: string) => number;
  waiting: Waiting;
  suggestions: string[];
}) {
  const [tab, setTab] = useState<Tab>("act");
  const [menu, setMenu] = useState(false);
  const [targeting, setTargeting] = useState(false);
  const mine = meta.heroIds.filter((id) => s.party[id]);
  const turnId = s.combat ? (s.combat.order[s.combat.turn]?.id ?? null) : null;
  const [pick, setPick] = useState<string | null>(null);
  // Follow whichever of your heroes is up
  useEffect(() => {
    if (turnId && mine.includes(turnId)) setPick(turnId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnId]);
  const heroId = pick && mine.includes(pick) ? pick : (mine[0] ?? meta.heroIds[0] ?? "");
  const c = s.party[heroId];
  const h = heroes.find((x) => x.id === heroId);
  const sheet: CharacterSheet | null = useMemo(() => {
    if (!h) return null;
    try {
      return deriveSheet(h, ruleset);
    } catch {
      return null;
    }
  }, [h, ruleset]);

  const myTurn = Boolean(turnId && turnId === heroId);
  const myRolls = Object.entries(s.pendingChecks).filter(([, p]) =>
    meta.heroIds.includes(p.characterId),
  );
  const say = useCallback(
    (text: string, via: "voice" | "text" = "text") => {
      if (!heroId || !text.trim()) return;
      void client.say(heroId, text.trim(), via);
    },
    [client, heroId],
  );
  const busy = thinking || Object.keys(s.pendingChecks).length > 0;

  // The Dungeon Master's latest words
  const latest = [...events].reverse().find((e) => e.type === "narration");
  const lastSaid = [...events].reverse().find((e) => e.type === "player.said");

  // Banner: whose move is it?
  const banner = thinking
    ? { tone: "dm", icon: "quill", text: "The Dungeon Master considers…", aside: "" }
    : myRolls.length
      ? {
          tone: "mine",
          icon: "d20",
          text: `Roll for ${myRolls[0]![1].label}`,
          aside: nameOf(myRolls[0]![1].characterId),
        }
      : s.combat
        ? myTurn
          ? {
              tone: "mine",
              icon: "sword",
              text: `Your turn · Round ${s.combat.round}`,
              aside: sheet ? `Move ${sheet.speed} ft · Action · Bonus` : "Move · Action · Bonus",
            }
          : {
              tone: "wait",
              icon: "sword",
              text: `${turnId ? nameOf(turnId) : "Someone"}'s turn`,
              aside: `Round ${s.combat.round}`,
            }
        : waiting.kind === "roll"
          ? {
              tone: "wait",
              icon: "d20",
              text: `${waiting.heroIds.map(nameOf).join(" and ")} to roll`,
              aside: "",
            }
          : {
              tone: "calm",
              icon: "compass",
              text: s.scene?.title ?? "The tale begins",
              aside: "Anyone may act",
            };

  const foes = Object.values(s.monsters).filter((m) => m.hp.current > 0);
  const weapon = sheet?.attacks[0];
  const caster = Boolean(sheet?.spellcasting);
  const combatActions: {
    icon: string;
    label: string;
    sub: string;
    run: () => void;
    tone?: string;
  }[] = [
    {
      icon: "sword",
      label: "Attack",
      sub: weapon?.name ?? "weapon",
      run: () => setTargeting(true),
    },
    { icon: "boot", label: "Move", sub: "on the board", run: () => setTab("map") },
    { icon: "shield", label: "Dodge", sub: "action", run: () => say("I take the Dodge action.") },
    { icon: "wind", label: "Dash", sub: "action", run: () => say("I Dash.") },
    caster
      ? { icon: "spark", label: "Cast", sub: "a spell", run: () => setTab("sheet") }
      : h?.classId === "fighter"
        ? {
            icon: "heart",
            label: "Second Wind",
            sub: "bonus action",
            run: () => say("I use Second Wind."),
          }
        : { icon: "hide", label: "Hide", sub: "action", run: () => say("I try to hide.") },
    { icon: "flask", label: "Item", sub: "use something", run: () => setTab("kit") },
    { icon: "help", label: "Help", sub: "an ally", run: () => say("I Help my nearest ally.") },
    { icon: "door", label: "Disengage", sub: "action", run: () => say("I Disengage.") },
    { icon: "skip", label: "End turn", sub: "", run: () => say("I end my turn."), tone: "end" },
  ];
  const exploreActions = [
    { icon: "chat", label: "Talk", sub: "say something", run: () => focusInput("I say: ") },
    {
      icon: "eye",
      label: "Look around",
      sub: sheet ? `Perception ${sign(sheet.skills.perception.modifier)}` : "",
      run: () => say("I look around carefully."),
    },
    { icon: "compass", label: "Move on", sub: "explore", run: () => setTab("map") },
    { icon: "hand", label: "Use or take", sub: "something here", run: () => focusInput("I ") },
  ];

  // Composer
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const focusInput = (prefix: string) => {
    setText(prefix);
    requestAnimationFrame(() => input.current?.focus());
  };
  const voice = useSpeechInput(useCallback((t: string) => say(t, "voice"), [say]));

  return (
    <div className="ctl">
      {/* Hero */}
      <header className="ctl-hero">
        <button
          className="ctl-portrait"
          onClick={() =>
            mine.length > 1 && setPick(mine[(mine.indexOf(heroId) + 1) % mine.length]!)
          }
          aria-label={mine.length > 1 ? "Switch hero" : (c?.name ?? "Your hero")}
        >
          {h && <img src={portrait(h.classId)} alt="" />}
          {mine.length > 1 && (
            <span className="ctl-swap">
              {mine.indexOf(heroId) + 1}/{mine.length}
            </span>
          )}
        </button>
        <div className="ctl-who">
          <div className="ctl-name display">{c?.name ?? h?.name ?? "Your hero"}</div>
          {sheet && (
            <div className="ctl-sub">
              {sheet.race.name} {sheet.class.name} · Level {sheet.level}
            </div>
          )}
          {c && (
            <>
              <div className="ctl-hp" aria-label={`${c.hp.current} of ${c.hp.max} hit points`}>
                <motion.i
                  animate={{
                    width: `${Math.max(0, Math.min(1, c.hp.current / Math.max(1, c.hp.max))) * 100}%`,
                  }}
                  className={c.hp.current / Math.max(1, c.hp.max) <= 0.35 ? "low" : ""}
                />
              </div>
              <div className="ctl-chips">
                <span className="ctl-stat">
                  {c.hp.current}/{c.hp.max} HP{c.hp.temp ? ` +${c.hp.temp}` : ""}
                </span>
                <span className="ctl-chip">AC {c.ac}</span>
                {sheet && <span className="ctl-chip">Speed {sheet.speed}</span>}
                {c.conditions.map((x) => (
                  <span key={x} className="ctl-chip bad">
                    {cap(x)}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
        <button className="ctl-menu-btn" onClick={() => setMenu(true)} aria-label="Menu">
          <Icon name="dots" size={26} />
        </button>
      </header>

      {/* Whose move */}
      <div className={`ctl-banner ${banner.tone}`} role="status">
        <Icon name={banner.icon} size={18} />
        <span className="ctl-banner-text">{banner.text}</span>
        {banner.aside && <span className="ctl-banner-aside">{banner.aside}</span>}
        {!connected && <span className="ctl-banner-aside bad">Reconnecting…</span>}
      </div>

      {/* Body */}
      <main className={`ctl-body tab-${tab}`}>
        {tab === "act" && (
          <>
            <button className="ctl-dm" onClick={() => setTab("story")} aria-label="Open the story">
              <div className="ctl-dm-who small-caps">
                {latest?.type === "narration" && latest.speaker !== "Narrator"
                  ? latest.speaker
                  : "The Dungeon Master"}
              </div>
              {latest?.type === "narration" ? (
                <InkReveal key={latest.id} text={latest.text} className="ctl-dm-text flavour" />
              ) : (
                <p className="ctl-dm-text flavour">The tale is about to begin. Watch the TV.</p>
              )}
              {lastSaid?.type === "player.said" && lastSaid.at > (latest?.at ?? "") && (
                <div className="ctl-dm-you">
                  {nameOf(lastSaid.characterId)}: “{lastSaid.text}”
                </div>
              )}
            </button>

            <AnimatePresence>
              {myRolls.slice(0, 2).map(([rid, p]) => (
                <motion.div
                  key={rid}
                  className="ctl-roll"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                >
                  <div className="ctl-roll-die" aria-hidden="true">
                    <Icon name="d20" size={34} />
                  </div>
                  <div className="ctl-roll-what">
                    <div className="display">{p.label}</div>
                    <div className="ctl-sub">
                      {nameOf(p.characterId)}
                      {p.dc ? ` · DC ${p.dc}` : ""}
                      {p.mode && p.mode !== "normal" ? ` · ${p.mode}` : ""}
                    </div>
                  </div>
                  <motion.button
                    className="ctl-roll-btn"
                    whileTap={{ scale: 0.92, rotate: -4 }}
                    onClick={() => void client.roll(rid)}
                  >
                    {p.kind === "roll" ? `Roll ${p.dice}` : "Roll"}
                  </motion.button>
                </motion.div>
              ))}
            </AnimatePresence>

            {!myRolls.length && suggestions.length > 0 && (
              <div className="ctl-suggest">
                {suggestions.slice(0, 3).map((x) => (
                  <button key={x} className="ctl-pill" disabled={busy} onClick={() => say(x)}>
                    {x}
                  </button>
                ))}
              </div>
            )}

            {!myRolls.length &&
              (targeting ? (
                <div className="ctl-targets">
                  <div className="ctl-targets-head small-caps">
                    Attack with {weapon?.name ?? "your weapon"}
                    {weapon ? ` · ${sign(weapon.attackBonus)} to hit · ${weapon.damage}` : ""}
                  </div>
                  <div className="ctl-grid cols-2">
                    {foes.map((f) => (
                      <button
                        key={f.id}
                        className="ctl-act"
                        disabled={busy}
                        onClick={() => {
                          setTargeting(false);
                          say(
                            `I attack the ${f.name}${weapon ? ` with my ${weapon.name.toLowerCase()}` : ""}.`,
                          );
                        }}
                      >
                        <span className="ctl-act-label">{f.name}</span>
                        <span className="ctl-act-sub">
                          {f.hp.current}/{f.hp.max} HP · AC {f.ac}
                        </span>
                      </button>
                    ))}
                    {!foes.length && <p className="ctl-sub">No foe in sight.</p>}
                    <button className="ctl-act end" onClick={() => setTargeting(false)}>
                      <span className="ctl-act-label">Back</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className={`ctl-grid ${s.combat ? "cols-3" : "cols-2"}`}>
                  {(s.combat ? combatActions : exploreActions).map((a, i) => (
                    <motion.button
                      key={a.label}
                      className={`ctl-act${"tone" in a && a.tone ? ` ${a.tone}` : ""}${i === 0 && (myTurn || !s.combat) ? " lead" : ""}`}
                      disabled={busy || (Boolean(s.combat) && !myTurn)}
                      whileTap={{ scale: 0.95 }}
                      onClick={a.run}
                    >
                      <Icon name={a.icon} size={s.combat ? 22 : 26} />
                      <span className="ctl-act-label">{a.label}</span>
                      {a.sub && <span className="ctl-act-sub">{a.sub}</span>}
                    </motion.button>
                  ))}
                </div>
              ))}
          </>
        )}

        {tab === "map" &&
          (map ? (
            <Board3D
              map={map}
              state={s}
              heroes={heroes}
              movable={meta.heroIds}
              stepsFor={stepsFor}
              onMove={(hid: string, to: Pt, revealed: [number, number][]) =>
                void client.move(hid, to.x, to.y, revealed)
              }
              compact
            />
          ) : (
            <p className="ctl-empty flavour">
              No map for this scene. Listen to the Dungeon Master.
            </p>
          ))}

        {tab === "sheet" && sheet && <SheetTab sheet={sheet} say={say} busy={busy} />}
        {tab === "kit" && h && <KitTab hero={h} sheet={sheet} c={c} say={say} busy={busy} />}
        {tab === "story" && (
          <div className="ctl-story">
            {events.slice(-60).map((e) => (
              <StoryLine key={e.id} e={e} fresh={false} nameOf={nameOf} />
            ))}
            <StoryEnd n={events.length} />
          </div>
        )}
      </main>

      {/* Speak or type */}
      <form
        className="ctl-say"
        onSubmit={(e) => {
          e.preventDefault();
          say(text);
          setText("");
          input.current?.blur();
        }}
      >
        <input
          ref={input}
          className="ctl-input hand-input"
          placeholder={
            voice.listening
              ? voice.interim || "Listening…"
              : `Say what ${c?.name ?? "your hero"} does…`
          }
          value={voice.listening ? voice.interim : text}
          onChange={(e) => setText(e.target.value)}
          disabled={thinking || voice.listening}
          aria-label="Your action"
          enterKeyHint="send"
        />
        {text.trim() ? (
          <button className="ctl-mic" type="submit" aria-label="Send">
            <Icon name="send" size={26} />
          </button>
        ) : (
          <button
            type="button"
            className={`ctl-mic${voice.listening ? " on" : ""}`}
            onClick={voice.listening ? voice.stop : voice.start}
            disabled={thinking || !voice.supported}
            aria-label={voice.listening ? "Stop listening" : "Speak your action"}
          >
            <Icon name="mic" size={28} />
          </button>
        )}
      </form>

      <nav className="ctl-tabs" aria-label="Controller">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? "on" : ""}
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id}
          >
            <Icon name={t.icon} size={22} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <AnimatePresence>
        {menu && (
          <motion.div
            className="ctl-sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMenu(false)}
          >
            <motion.div
              className="ctl-menu"
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="display gilt">{meta.name}</div>
              {meta.code && <div className="ctl-sub">Room code {meta.code}</div>}
              <button className="btn" onClick={() => setController(meta.id, false)}>
                Show the full table
              </button>
              {h && (
                <a className="btn" href={href({ name: "sheet", id: h.id })}>
                  Open {h.name}'s full sheet
                </a>
              )}
              <ReminderToggle meta={meta} />
              <a className="btn ghost" href={href({ name: "tables" })}>
                Leave the table
              </a>
              <button className="btn ghost" onClick={() => setMenu(false)}>
                Close
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StoryEnd({ n }: { n: number }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [n]);
  return <div ref={end} />;
}

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;

function SheetTab({
  sheet,
  say,
  busy,
}: {
  sheet: CharacterSheet;
  say: (t: string) => void;
  busy: boolean;
}) {
  const skills = Object.entries(sheet.skills)
    .filter(([, v]) => v.proficient)
    .slice(0, 8);
  return (
    <div className="ctl-sheet">
      <div className="ctl-abilities">
        {ABILITIES.map((a) => (
          <div key={a} className="ctl-ability">
            <span className="small-caps">{a}</span>
            <strong className="display">{sign(sheet.modifiers[a])}</strong>
            <span className="ctl-sub">{sheet.scores[a]}</span>
          </div>
        ))}
      </div>
      <div className="ctl-row3">
        <div>
          <span className="small-caps">Prof.</span>
          <strong>{sign(sheet.proficiencyBonus)}</strong>
        </div>
        <div>
          <span className="small-caps">Init.</span>
          <strong>{sign(sheet.initiative)}</strong>
        </div>
        <div>
          <span className="small-caps">Passive</span>
          <strong>{sheet.passivePerception}</strong>
        </div>
      </div>
      {sheet.spellcasting && (
        <div className="ctl-spell small-caps">
          Spell save DC {sheet.spellcasting.saveDc} · spell attack{" "}
          {sign(sheet.spellcasting.attackBonus)}
          <button className="ctl-pill" disabled={busy} onClick={() => say("I cast a spell.")}>
            Cast a spell
          </button>
        </div>
      )}
      <div className="ctl-skills">
        {skills.map(([k, v]) => (
          <button
            key={k}
            className="ctl-skill"
            disabled={busy}
            onClick={() => say(`I try ${cap(k)}.`)}
          >
            <span>{cap(k)}</span>
            <strong>{sign(v.modifier)}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}

function KitTab({
  hero,
  sheet,
  c,
  say,
  busy,
}: {
  hero: Character;
  sheet: CharacterSheet | null;
  c: CampaignState["party"][string] | undefined;
  say: (t: string) => void;
  busy: boolean;
}) {
  const items = [...hero.equipment.map((e) => ({ item: e.item, qty: e.qty })), ...(c?.items ?? [])];
  return (
    <div className="ctl-kit">
      {sheet && sheet.attacks.length > 0 && (
        <div className="ctl-attacks">
          {sheet.attacks.map((a) => (
            <div key={a.itemId} className="ctl-attack">
              <Icon name="sword" size={18} />
              <span className="display">{a.name}</span>
              <span className="ctl-sub">
                {sign(a.attackBonus)} · {a.damage} {a.damageType}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="ctl-items">
        {items.map((it, i) => (
          <button
            key={`${it.item}-${i}`}
            className="ctl-item"
            disabled={busy}
            onClick={() => say(`I use my ${cap(it.item).toLowerCase()}.`)}
          >
            <span>{cap(it.item)}</span>
            {it.qty > 1 && <span className="ctl-sub">×{it.qty}</span>}
          </button>
        ))}
      </div>
      <div className="ctl-gold small-caps">
        {c?.gold ?? hero.gold ?? 0} gold · {c?.xp ?? 0} XP
      </div>
    </div>
  );
}
