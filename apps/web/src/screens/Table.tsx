import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PEER } from "../state/p2p";
import { AnimatePresence, motion } from "motion/react";
import { generateMap } from "@dnd/mapgen";
import { Board3D as Board } from "../components/board3d/Board3D";
import {
  deriveSheet,
  currentTurn,
  type Combatant,
  type GameEvent,
  type RollEvent,
} from "@dnd/rules-engine";
import { liveEvents, waitingOn } from "@dnd/dm";
import { Frame, Divider } from "../components/Frame";
import { InkReveal } from "../components/Ink";
import { Handwriting } from "../components/Handwriting";
import { RollFaces, describeRoll } from "../components/DiceTray";
import { Token } from "../components/Sigil";
import { characterStore, settingsStore, useRuleset } from "../state/stores";
import { href } from "../state/router";
import {
  tableStore,
  useJoinUrl,
  useSnapshot,
  useTableClient,
  type TableClient,
  setController,
  type TableMeta,
} from "../state/tables";
import { isSubscribed, pushSupport, subscribeToTurns, unsubscribeFromTurns } from "../state/push";
import { QrCode } from "../components/QrCode";
import { Captions } from "../components/Captions";
import { useAmbience } from "../state/ambience";
import { browserNarrator, narrateEvents, useStoryteller, useSpeechInput } from "../state/voice";
import { defaultToken, initialsOf } from "./creator-logic";
import { Controller } from "./Controller";
import { curly } from "../state/quotes";
import { campOf } from "../state/camp";
import { PartyPrompts, WhisperCard, useWhisper } from "../components/PartyPrompts";

export function HpBar({ c }: { c: Combatant }) {
  const pct = Math.max(0, Math.min(1, c.hp.current / Math.max(1, c.hp.max)));
  const tone = pct > 0.5 ? "var(--verdant)" : pct > 0.2 ? "var(--gold-500)" : "var(--blood-bright)";
  return (
    <div
      aria-label={`${c.hp.current} of ${c.hp.max} hit points`}
      style={{ display: "grid", gap: 2 }}
    >
      <div
        style={{ height: 6, borderRadius: 3, background: "rgba(0,0,0,0.35)", overflow: "hidden" }}
      >
        <motion.div
          animate={{ width: `${pct * 100}%` }}
          transition={{ duration: 0.6 }}
          style={{ height: "100%", background: tone }}
        />
      </div>
      <div className="small-caps" style={{ fontSize: "0.7rem", opacity: 0.8 }}>
        {c.hp.current}/{c.hp.max} HP{c.hp.temp ? ` +${c.hp.temp}` : ""} · AC {c.ac}
        {c.conditions.length ? ` · ${c.conditions.join(", ")}` : ""}
      </div>
    </div>
  );
}

export function StoryLine({
  e,
  fresh,
  nameOf,
}: {
  e: GameEvent;
  fresh: boolean;
  nameOf: (id: string) => string;
}) {
  switch (e.type) {
    case "narration":
      return (
        <div className="story-narration">
          {e.speaker !== "Narrator" && <div className="speaker small-caps">{e.speaker}</div>}
          {fresh ? (
            <InkReveal text={e.text} className="flavour" />
          ) : (
            <p className="flavour">{curly(e.text)}</p>
          )}
        </div>
      );
    case "player.said":
      return (
        <div className="story-player">
          <span className="small-caps who">
            {nameOf(e.characterId)}
            {e.via === "voice" ? " (spoken)" : ""}
          </span>
          <Handwriting text={e.text} animate={fresh} />
        </div>
      );
    case "roll": {
      const d = describeRoll(e as RollEvent);
      const r = e.result;
      const ok = r.kind === "d20" ? r.success : undefined;
      return (
        <div className="story-roll">
          <RollFaces e={e as RollEvent} size={34} />
          <div>
            <div className="small-caps" style={{ fontSize: "0.75rem" }}>
              {nameOf(e.actor)} · {e.label}
            </div>
            <div>
              <strong className="display" style={{ fontSize: "1.3rem" }}>
                {d.total}
              </strong>{" "}
              <span className="muted">{d.detail}</span>
              {ok !== undefined && (
                <span className={`tag ${ok ? "" : "red"}`} style={{ marginLeft: 8 }}>
                  {ok ? "Success" : "Failure"}
                </span>
              )}
            </div>
          </div>
        </div>
      );
    }
    case "whisper":
      return (
        <div className="story-whisper">
          <span className="small-caps">Only {nameOf(e.characterId)} knows</span>
          <p className="flavour">{curly(e.text)}</p>
        </div>
      );
    case "scene.set":
      return (
        <div className="story-scene">
          <Divider glyph="❦" />
          <h3 className="display" style={{ textAlign: "center", margin: 0 }}>
            {e.title}
          </h3>
          <p className="muted" style={{ textAlign: "center", marginTop: 4 }}>
            {e.description}
          </p>
        </div>
      );
    case "check.requested":
      return (
        <SystemLine>{`The Dungeon Master calls for ${e.kind === "roll" ? `${e.label} (${e.dice})` : e.label} from ${nameOf(e.characterId)}`}</SystemLine>
      );
    case "damage.applied":
      return (
        <SystemLine tone="blood">{`${nameOf(e.targetId)} takes ${e.amount}${e.damageType ? ` ${e.damageType}` : ""} damage${e.critical ? " (critical)" : ""}`}</SystemLine>
      );
    case "healed":
      return (
        <SystemLine tone="ok">{`${nameOf(e.targetId)} recovers ${e.amount} hit points`}</SystemLine>
      );
    case "monster.spawned":
      return <SystemLine tone="blood">{`${e.name} appears`}</SystemLine>;
    case "monster.removed":
      return <SystemLine>{`${nameOf(e.instanceId)} is defeated`}</SystemLine>;
    case "combat.started":
      return (
        <SystemLine tone="blood">{`Roll for initiative! ${e.order.map((o) => `${nameOf(o.id)} ${o.initiative}`).join(", ")}`}</SystemLine>
      );
    case "combat.ended":
      return <SystemLine tone="ok">The battle is over</SystemLine>;
    case "xp.awarded":
      return (
        <SystemLine tone="gold">{`${e.amount} experience${e.reason ? `: ${e.reason}` : ""}`}</SystemLine>
      );
    case "item.gained":
      return (
        <SystemLine tone="gold">{`${nameOf(e.characterId)} gains ${e.qty > 1 ? `${e.qty} × ` : ""}${e.item.replace(/-/g, " ")}`}</SystemLine>
      );
    case "gold.changed":
      return (
        <SystemLine tone="gold">{`${nameOf(e.characterId)} ${e.amount >= 0 ? "gains" : "spends"} ${Math.abs(e.amount)} gp`}</SystemLine>
      );
    case "quest.updated":
      return (
        <SystemLine tone="gold">{`Quest ${e.status === "active" ? "begun" : e.status}: ${e.title}`}</SystemLine>
      );
    case "condition.added":
      return <SystemLine tone="blood">{`${nameOf(e.targetId)} is ${e.condition}`}</SystemLine>;
    case "condition.removed":
      return <SystemLine>{`${nameOf(e.targetId)} is no longer ${e.condition}`}</SystemLine>;
    case "note":
      return <SystemLine>{e.text}</SystemLine>;
    default:
      return null;
  }
}

function SystemLine({ children, tone }: { children: string; tone?: "blood" | "ok" | "gold" }) {
  const color =
    { blood: "var(--blood)", ok: "var(--ok)", gold: "var(--gold-700)" }[tone ?? "gold"] ??
    "var(--ink-faded)";
  return (
    <div className="story-system small-caps" style={{ color: tone ? color : "var(--ink-faded)" }}>
      ✦ {children}
    </div>
  );
}

function Composer({
  client,
  heroIds,
  nameOf,
  suggestions,
  disabled,
  turnId,
}: {
  client: TableClient;
  heroIds: string[];
  nameOf: (id: string) => string;
  suggestions: string[];
  disabled: boolean;
  turnId?: string | undefined;
}) {
  const [speaker, setSpeaker] = useState(heroIds[0] ?? "");
  // In combat, speak as whichever of your heroes is up.
  useEffect(() => {
    if (turnId && heroIds.includes(turnId)) setSpeaker(turnId);
  }, [turnId, heroIds]);
  const [text, setText] = useState("");
  const send = useCallback(
    (t: string, via: "voice" | "text") => {
      const clean = t.trim();
      if (!clean || !speaker) return;
      setText("");
      void client.say(speaker, clean, via);
    },
    [client, speaker],
  );
  const voice = useSpeechInput(useCallback((t: string) => send(t, "voice"), [send]));
  return (
    <div className="composer leather-panel">
      {suggestions.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {suggestions.map((s) => (
            <button
              key={s}
              className="btn small ghost"
              disabled={disabled}
              onClick={() => send(s, "text")}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text, "text");
        }}
        style={{ display: "flex", gap: 8, alignItems: "center" }}
      >
        {heroIds.length > 1 && (
          <select
            className="ink-select"
            aria-label="Speaking as"
            value={speaker}
            onChange={(e) => setSpeaker(e.target.value)}
            style={{ maxWidth: 150 }}
          >
            {heroIds.map((id) => (
              <option key={id} value={id}>
                {nameOf(id)}
              </option>
            ))}
          </select>
        )}
        <input
          className="ink-input hand-input"
          placeholder={
            voice.listening ? voice.interim || "Listening…" : `What does ${nameOf(speaker)} do?`
          }
          value={voice.listening ? voice.interim : text}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled || voice.listening}
          aria-label="Your action"
          style={{ flex: 1 }}
        />
        {voice.supported && (
          <button
            type="button"
            className={`btn small ${voice.listening ? "primary" : "ghost"}`}
            onClick={voice.listening ? voice.stop : voice.start}
            disabled={disabled}
            aria-label={voice.listening ? "Stop listening" : "Speak your action"}
            title="Speak your action"
          >
            {voice.listening ? "● Listening" : "🎙"}
          </button>
        )}
        <button className="btn small primary" type="submit" disabled={disabled || !text.trim()}>
          Act
        </button>
      </form>
      {voice.error && (
        <p className="muted" style={{ margin: "6px 0 0" }}>
          {voice.error}
        </p>
      )}
    </div>
  );
}

export function Table({ id }: { id: string }) {
  const meta = tableStore.use().find((t) => t.id === id);
  const { ruleset } = useRuleset();
  const client = useTableClient(meta, ruleset);
  const snap = useSnapshot(client);
  const ownHeroes = characterStore.use();
  // Heroes played from other phones come from the server's roster.
  const heroes = useMemo(
    () => [...ownHeroes, ...snap.roster.filter((r) => !ownHeroes.some((h) => h.id === r.id))],
    [ownHeroes, snap.roster],
  );
  const settings = settingsStore.use();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const s = useMemo(() => campOf(snap.state), [snap.state]);
  const events = useMemo(() => liveEvents(snap.events), [snap.events]);
  const nameOf = useCallback(
    (cid: string) =>
      s.party[cid]?.name ??
      s.monsters[cid]?.name ??
      heroes.find((h) => h.id === cid)?.name ??
      (cid === "dm" ? "The Dungeon Master" : cid),
    [s, heroes],
  );

  // Narrate new DM lines aloud (not the backlog on first load).
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (seen.current === null) {
      if (events.length) seen.current = events.length;
      return;
    }
    const fresh = events.slice(seen.current);
    seen.current = events.length;
    // A phone used as a controller stays quiet: the TV tells the tale.
    const asController =
      meta?.mode === "remote" &&
      (meta.controller ?? window.matchMedia("(max-width: 700px)").matches);
    if (!settings.narrate || asController) return;
    narrateEvents(fresh, meta?.server !== PEER ? meta?.server : undefined);
  }, [events, settings.narrate, meta?.server, meta?.mode, meta?.controller]);
  useEffect(() => () => browserNarrator.stop(), []);

  useStoryteller(Boolean(meta) && meta?.mode !== "remote");
  useAmbience(
    s.scene?.ambience,
    settings.ambience && meta?.mode !== "remote",
    settings.ambienceVolume,
  );
  const sceneMap = s.scene?.map;
  const map = useMemo(
    () => (sceneMap ? generateMap(sceneMap.kind, sceneMap.seed, sceneMap.plan) : null),
    [sceneMap],
  );
  const [view, setView] = useState<"story" | "map">("story");
  // Battle starts: show the board.
  const inCombat = Boolean(s.combat);
  useEffect(() => {
    if (inCombat) setView("map");
  }, [inCombat]);

  // Whose move is it? Tell this player when it is theirs, even in a background tab.
  const waiting = waitingOn(s, snap.thinking);
  const myMove =
    !!meta && waiting.kind !== "dm" && waiting.heroIds.some((h) => meta.heroIds.includes(h));
  const myUrgentMove = myMove && waiting.kind !== "anyone";
  useEffect(() => {
    const base = meta ? `${meta.name} · D&D Digital` : "D&D Digital";
    document.title = myUrgentMove ? `● Your move · ${base}` : base;
    return () => {
      document.title = "D&D Digital";
    };
  }, [myUrgentMove, meta]);
  const nudged = useRef<string | null>(null);
  useEffect(() => {
    if (!myUrgentMove || nudged.current === waiting.key) return;
    nudged.current = waiting.key;
    if (!document.hidden) return;
    navigator.vibrate?.([120, 60, 120]);
    if ("Notification" in window && Notification.permission === "granted" && meta)
      try {
        new Notification(`${meta.name}: your move`, { body: waiting.reason, tag: meta.id });
      } catch {
        /* some phones only allow notifications from the service worker */
      }
  }, [myUrgentMove, waiting.key, waiting.reason, meta]);

  const { whisper, putAway } = useWhisper(s, meta?.heroIds ?? []);
  const feedEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces matter: newer browsers return a promise from scrollIntoView.
    void feedEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [events.length, snap.thinking]);

  if (!meta)
    return (
      <Frame>
        <p className="flavour" style={{ textAlign: "center" }}>
          This table has been put away.{" "}
          <a href={href({ name: "tables" })}>Back to the adventures.</a>
        </p>
      </Frame>
    );
  if (!client) return null;

  const lastNarration = [...events].reverse().find((e) => e.type === "narration");
  const suggestions =
    lastNarration?.type === "narration" && !snap.thinking ? (lastNarration.suggestions ?? []) : [];
  const pending = Object.entries(s.pendingChecks);
  const stepsFor = (hid: string) => {
    if (!s.combat) return Infinity;
    if (turn?.id !== hid) return 0;
    const h = heroes.find((x) => x.id === hid);
    try {
      return h ? Math.floor(deriveSheet(h, ruleset).speed / 5) : 6;
    } catch {
      return 6;
    }
  };
  const turn = currentTurn(s);
  const freshFrom = Math.max(0, events.length - 4);
  const party = Object.values(s.party);
  const foes = Object.values(s.monsters);
  const quests = Object.entries(s.quests);
  // Phones default to the controller; a big screen to the full table.
  const controller = meta.controller ?? window.matchMedia("(max-width: 700px)").matches;
  const mine = party.filter((c) => meta.heroIds.includes(c.id));
  const latest = [...events]
    .reverse()
    .find((e) => e.type === "narration" || e.type === "player.said");

  if (controller)
    return (
      <Controller
        meta={meta}
        client={client}
        state={s}
        thinking={snap.thinking}
        connected={snap.connected}
        error={snap.error}
        events={events}
        heroes={heroes}
        ruleset={ruleset}
        map={map}
        nameOf={nameOf}
        waiting={waiting}
        suggestions={suggestions}
      />
    );

  return (
    <div className={`table-layout${controller ? " controller" : ""}`}>
      <Captions className="floating" />
      <div className="table-main">
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: "0.8rem",
          }}
        >
          <div>
            <h1
              className="display gilt"
              style={{ margin: 0, fontSize: "clamp(1.4rem, 3vw, 2rem)" }}
            >
              {meta.name}
            </h1>
            {s.scene && (
              <div className="flavour on-dark" style={{ opacity: 0.85 }}>
                {s.scene.title}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {meta.code && (
              <button
                className="btn small ghost"
                onClick={() => setInviteOpen((o) => !o)}
                aria-expanded={inviteOpen}
                title="Room code: other phones and the TV join with this"
              >
                Room {meta.code}
              </button>
            )}
            {meta.mode === "remote" && (
              <button
                className="btn small ghost"
                onClick={() => setController(meta.id, !controller)}
                aria-pressed={controller}
                title="Controller: just your hero and your actions, while the TV shows the board"
              >
                {controller ? "📖 Full table" : "🎮 Controller"}
              </button>
            )}
            {!controller && (
              <a
                className="btn small ghost"
                href={href({ name: "tv", id: meta.id })}
                title="Show the shared board on a TV or big screen"
              >
                📺 TV view
              </a>
            )}
            {meta.mode === "remote" && meta.server !== PEER && <ReminderToggle meta={meta} />}
            {!snap.connected && <span className="tag red">Reconnecting…</span>}
            {!controller && (
              <button
                className="btn small ghost"
                onClick={() => settingsStore.set((x) => ({ ...x, narrate: !x.narrate }))}
                aria-pressed={settings.narrate}
                title="Read the Dungeon Master's words aloud"
              >
                {settings.narrate ? "🔊 Narrator on" : "🔈 Narrator off"}
              </button>
            )}
          </div>
        </header>
        <AnimatePresence>
          {inviteOpen && meta.code && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              style={{ overflow: "hidden" }}
            >
              <Invite meta={meta} />
            </motion.div>
          )}
        </AnimatePresence>
        {controller && (
          <div className="controller-heroes">
            {mine.map((c) => {
              const h = heroes.find((x) => x.id === c.id);
              return (
                <a
                  key={c.id}
                  href={href({ name: "sheet", id: c.id })}
                  className={`leather-panel controller-hero${turn?.id === c.id ? " active" : ""}`}
                >
                  {h && (
                    <Token
                      style={h.token ?? defaultToken(h.classId)}
                      size={48}
                      initials={initialsOf(h.name)}
                    />
                  )}
                  <div style={{ flex: 1 }}>
                    <div className="display">{c.name}</div>
                    <HpBar c={c} />
                    <div className="small-caps" style={{ fontSize: "0.68rem", opacity: 0.75 }}>
                      {c.xp ?? 0} XP · {c.gold ?? 0} gp
                      {c.conditions.length ? ` · ${c.conditions.join(", ")}` : ""}
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        )}
        {controller && (
          <Frame className="story controller-latest" padded>
            <div className="small-caps muted" style={{ marginBottom: 4 }}>
              {s.scene?.title ?? "The story so far"} · on the TV
            </div>
            {latest ? (
              <StoryLine e={latest} fresh nameOf={nameOf} />
            ) : (
              <p className="flavour">The tale is about to begin.</p>
            )}
            {snap.thinking && (
              <div className="story-system thinking">
                <span className="quill" aria-hidden="true">
                  ✒
                </span>{" "}
                The Dungeon Master considers…
              </div>
            )}
          </Frame>
        )}
        {!controller && map && (
          <div className="view-tabs" role="tablist" aria-label="View">
            {(["story", "map"] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                className={`btn small ${view === v ? "primary" : "ghost"}`}
                onClick={() => setView(v)}
              >
                {v === "story" ? "The story" : "The map"}
              </button>
            ))}
          </div>
        )}
        {map && ((!controller && view === "map") || (controller && inCombat && myUrgentMove)) && (
          <Board
            map={map}
            state={s}
            heroes={heroes}
            movable={meta.heroIds}
            stepsFor={stepsFor}
            onMove={(hid, to) => void client.move(hid, to.x, to.y)}
          />
        )}
        <Frame
          className="story"
          padded
          style={controller || (view === "map" && map) ? { display: "none" } : undefined}
        >
          <div className="story-feed" aria-live="polite">
            {events.map((e, i) =>
              e.type === "whisper" && !meta.heroIds.includes(e.characterId) ? null : (
                <StoryLine key={e.id} e={e} fresh={i >= freshFrom} nameOf={nameOf} />
              ),
            )}
            <AnimatePresence>
              {snap.thinking && (
                <motion.div
                  className="story-system thinking"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                >
                  <span className="quill" aria-hidden="true">
                    ✒
                  </span>{" "}
                  The Dungeon Master considers…
                </motion.div>
              )}
            </AnimatePresence>
            <div ref={feedEnd} />
          </div>
        </Frame>
        {snap.error && (
          <p className="tag red" style={{ marginTop: 8 }}>
            {snap.error}
          </p>
        )}
        <PartyPrompts
          state={s}
          mine={meta.heroIds}
          heroes={heroes}
          nameOf={nameOf}
          party={async (move) => setRefused(await client.party(move))}
        />
        {refused && <p className="tag red">{refused}</p>}
        <AnimatePresence>
          {whisper && (
            <WhisperCard
              key={whisper.id}
              to={nameOf(whisper.characterId)}
              text={whisper.text}
              onKeep={() => putAway(whisper.id)}
              onShare={() => {
                putAway(whisper.id);
                void client.say(
                  whisper.characterId,
                  `I tell the others: ${whisper.secret ?? whisper.text}`,
                  "text",
                  `share:${whisper.id}`,
                );
              }}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {pending.map(([rid, p]) => (
            <motion.div
              key={rid}
              className="roll-call"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
            >
              <div>
                <div className="small-caps" style={{ color: "var(--gold-300)" }}>
                  {nameOf(p.characterId)}
                </div>
                <div className="display" style={{ fontSize: "1.2rem" }}>
                  {p.label}
                  {p.mode && p.mode !== "normal" ? ` (${p.mode})` : ""}
                </div>
                {(p.dc || p.stakes) && (
                  <div className="muted">
                    {[p.dc ? `Needs ${p.dc} or more` : "", p.stakes ?? ""]
                      .filter(Boolean)
                      .join(". ")}
                  </div>
                )}
              </div>
              <motion.button
                className="btn primary"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95, rotate: -4 }}
                disabled={!meta.heroIds.includes(p.characterId)}
                onClick={() => void client.roll(rid)}
              >
                {p.kind === "roll" ? `Roll ${p.dice}` : "Roll the d20"}
              </motion.button>
            </motion.div>
          ))}
        </AnimatePresence>
        {!snap.thinking && !/dm|gather|vote|react/.test(waiting.kind) && (
          <div className={`waiting-line small-caps${myUrgentMove ? " mine" : ""}`}>
            {waiting.kind === "roll"
              ? `${waiting.heroIds.map(nameOf).join(" and ")} to roll`
              : waiting.kind === "turn"
                ? `${nameOf(waiting.heroIds[0]!)}'s turn${myUrgentMove ? ": your move" : ""}`
                : "Anyone may act"}
          </div>
        )}
        <Composer
          client={client}
          heroIds={meta.heroIds}
          nameOf={nameOf}
          suggestions={suggestions}
          disabled={snap.thinking || pending.length > 0 || Boolean(s.gathering || s.reaction)}
          turnId={turn?.id}
        />
      </div>

      <aside className="table-side" style={controller ? { display: "none" } : undefined}>
        <section className="leather-panel side-card">
          <h2 className="display gilt side-title">The party</h2>
          {party.map((c) => {
            const h = heroes.find((x) => x.id === c.id);
            return (
              <div key={c.id} className={`side-row${turn?.id === c.id ? " active" : ""}`}>
                {h && (
                  <Token
                    style={h.token ?? defaultToken(h.classId)}
                    size={40}
                    initials={initialsOf(h.name)}
                  />
                )}
                <div style={{ flex: 1 }}>
                  {meta.heroIds.includes(c.id) ? (
                    <a
                      href={href({ name: "sheet", id: c.id })}
                      className="display"
                      style={{ color: "var(--parchment-50)", textDecoration: "none" }}
                    >
                      {c.name}
                    </a>
                  ) : (
                    <span className="display">{c.name}</span>
                  )}
                  <HpBar c={c} />
                  <div className="small-caps" style={{ fontSize: "0.68rem", opacity: 0.7 }}>
                    {c.xp ?? 0} XP · {c.gold ?? 0} gp
                  </div>
                </div>
              </div>
            );
          })}
        </section>
        {foes.length > 0 && (
          <section className="leather-panel side-card">
            <h2 className="display gilt side-title">Foes</h2>
            {foes.map((m) => (
              <div key={m.id} className={`side-row${turn?.id === m.id ? " active" : ""}`}>
                <div className="foe-mark" aria-hidden="true">
                  ☠
                </div>
                <div style={{ flex: 1 }}>
                  <div className="display">{m.name}</div>
                  <HpBar c={m} />
                </div>
              </div>
            ))}
          </section>
        )}
        {s.combat && (
          <section className="leather-panel side-card">
            <h2 className="display gilt side-title">Initiative · round {s.combat.round}</h2>
            <ol style={{ margin: 0, paddingLeft: "1.2rem" }}>
              {s.combat.order.map((o) => (
                <li
                  key={o.id}
                  style={{
                    fontWeight: turn?.id === o.id ? 700 : 400,
                    color: turn?.id === o.id ? "var(--gold-300)" : undefined,
                  }}
                >
                  {nameOf(o.id)} <span className="muted">({o.initiative})</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {quests.length > 0 && (
          <section className="leather-panel side-card">
            <h2 className="display gilt side-title">Quests</h2>
            {quests.map(([qid, q]) => (
              <div key={qid} style={{ marginBottom: 6 }}>
                <div
                  className="display"
                  style={{ textDecoration: q.status === "completed" ? "line-through" : undefined }}
                >
                  {q.title}
                </div>
                {q.notes.at(-1) && (
                  <div className="muted" style={{ fontSize: "0.85rem" }}>
                    {q.notes.at(-1)}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}
      </aside>
    </div>
  );
}

function Invite({ meta }: { meta: TableMeta }) {
  const url = useJoinUrl(meta);
  return (
    <div className="invite leather-panel">
      {url && <QrCode text={url} size={140} label="Scan to join this table" />}
      <div>
        <div className="small-caps muted">Room code</div>
        <div className="display invite-code">{meta.code}</div>
        <p className="flavour on-dark" style={{ margin: "4px 0" }}>
          Friends scan this, or open <strong>{url?.replace(/#.*$/, "") ?? meta.server}</strong> and
          enter the code. Open the TV view on the big screen.
        </p>
      </div>
    </div>
  );
}

export function ReminderToggle({ meta }: { meta: TableMeta }) {
  const [on, setOn] = useState(() => isSubscribed(meta));
  // Reminders come from a game server; a table hosted on a device has none.
  const noServer = meta.server === PEER;
  const [note, setNote] = useState<string | null>(null);
  const support = pushSupport();
  if (support === "unsupported" || noServer) return null;
  return (
    <>
      <button
        className="btn small ghost"
        aria-pressed={on}
        title={
          support === "insecure"
            ? "Reminders need a secure (https) address"
            : "Get a notification when it is your move"
        }
        onClick={async () => {
          setNote(null);
          try {
            if (on) {
              await unsubscribeFromTurns(meta);
              setOn(false);
            } else {
              await subscribeToTurns(meta);
              setOn(true);
            }
          } catch (e) {
            setNote((e as Error).message);
          }
        }}
      >
        {on ? "🔔 Reminders on" : "🔕 Remind me"}
      </button>
      {note && <span className="tag red">{note}</span>}
    </>
  );
}
