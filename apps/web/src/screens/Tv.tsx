/**
 * The TV: the shared board everyone looks up at. It shows the map, the
 * party, whose move it is and the Dungeon Master's latest words, reads them
 * aloud, and puts each roll centre stage. Phones join from the code in the
 * corner; nothing here needs touching once it is up.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { generateMap } from "@dnd/mapgen";
import { currentTurn, type GameEvent, type RollEvent } from "@dnd/rules-engine";
import { liveEvents, waitingOn } from "@dnd/dm";
import { Board3D as Board } from "../components/board3d/Board3D";
import { useTheme } from "../components/board3d/stage";
import { Moments } from "../components/Moments";
import { InkReveal } from "../components/Ink";
import { QrCode } from "../components/QrCode";
import { RollFaces, describeRoll } from "../components/DiceTray";
import { Icon } from "../components/Icon";
import { foeModel, heroModel } from "../components/board3d/assets";
import { Handwriting } from "../components/Handwriting";
import { kokoroStatus } from "../state/kokoro";
import { pace, settingsStore, SPEEDS, useRuleset, type GameSpeed } from "../state/stores";
import { href } from "../state/router";
import {
  lookupCode,
  spectatorMeta,
  tableStore,
  useGameServer,
  useJoinUrl,
  useSnapshot,
  useTableClient,
  type TableMeta,
} from "../state/tables";
import { campOf, campfireOf } from "../state/camp";
import { DangerPips, Seats, whereTo } from "../components/PartyPrompts";
import { Captions } from "../components/Captions";
import { PEER } from "../state/p2p";
import { useAmbience } from "../state/ambience";
import { browserNarrator, narrateEvents, useStoryteller } from "../state/voice";

/** A saved table on this device, or a room code on the game server or a host device. */
function useTvMeta(key: string): { meta?: TableMeta; error?: string } {
  const local = tableStore
    .use()
    .find((t) => t.id === key || (t.mode === "host" && t.code === key.toUpperCase()));
  const server = useGameServer();
  const [remote, setRemote] = useState<{ meta?: TableMeta; error?: string }>({});
  useEffect(() => {
    if (local || !server.checked) return;
    let live = true;
    (async () => {
      for (const where of [server.url, PEER].filter((x): x is string => Boolean(x))) {
        try {
          const info = await lookupCode(where, key);
          if (live) setRemote({ meta: spectatorMeta(where, info) });
          return;
        } catch (e) {
          if (live && where === PEER) return setRemote({ error: (e as Error).message });
        }
      }
      if (live) setRemote({ error: "No table with that code" });
    })();
    return () => {
      live = false;
    };
  }, [local, server.checked, server.url, key]);
  if (local) return { meta: local };
  return remote;
}

/** The parts of the TV screen the overlays cover, so the camera frames the rest. */
function useTvInsets() {
  const calc = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w < 900) return { top: 0, right: 0, bottom: 0, left: 0 };
    return {
      top: h * 0.1,
      right: Math.min(Math.max(300, w * 0.19), 460) + w * 0.03,
      bottom: h * 0.2,
      left: w * 0.01,
    };
  };
  const [v, setV] = useState(calc);
  useEffect(() => {
    const on = () => setV(calc());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return v;
}

const portraitUrl = (model: string) => new URL(`./portraits/${model}.png`, document.baseURI).href;

export function Tv({ id }: { id: string }) {
  const { meta, error } = useTvMeta(id);
  if (!meta)
    return (
      <div className="tv tv-empty">
        <p className="flavour on-dark">{error ?? "Lighting the candles…"}</p>
        <a className="btn ghost" href={href({ name: "tables" })}>
          Back to the adventures
        </a>
      </div>
    );
  return <TvTable meta={meta} />;
}

function TvTable({ meta }: { meta: TableMeta }) {
  const { ruleset } = useRuleset();
  const client = useTableClient(meta, ruleset);
  const snap = useSnapshot(client);
  const settings = settingsStore.use();
  const joinUrl = useJoinUrl(meta);
  const s = useMemo(() => campOf(snap.state), [snap.state]);
  const events = useMemo(() => liveEvents(snap.events), [snap.events]);
  const roster = snap.roster;
  const nameOf = useCallback(
    (cid: string) =>
      s.party[cid]?.name ??
      s.monsters[cid]?.name ??
      roster.find((h) => h.id === cid)?.name ??
      (cid === "dm" ? "The Dungeon Master" : cid),
    [s, roster],
  );

  // Read new narration aloud, and spotlight each new roll.
  const seen = useRef<number | null>(null);
  const [spotlight, setSpotlight] = useState<RollEvent | null>(null);
  const party0 = useRef(s.party);
  party0.current = s.party;
  useEffect(() => {
    if (seen.current === null) {
      if (events.length) seen.current = events.length;
      return;
    }
    const fresh = events.slice(seen.current);
    seen.current = events.length;
    const server = meta?.server !== PEER ? meta?.server : undefined;
    narrateEvents(fresh, server);
    const roll = fresh.filter((e) => e.type === "roll").at(-1);
    if (roll) setSpotlight(roll as RollEvent);
  }, [events, meta?.server]);
  useEffect(() => () => browserNarrator.stop(), []);
  useEffect(() => {
    if (!spotlight) return;
    // Heroes' rolls get their moment; foes' rolls only a glance
    const mine = Boolean(party0.current[spotlight.actor]);
    const t = setTimeout(() => setSpotlight(null), (mine ? 2600 : 1100) / pace());
    return () => clearTimeout(t);
  }, [spotlight]);

  useStoryteller(true, meta.server !== PEER ? meta.server : undefined);
  const voice = useSyncExternalStore(kokoroStatus.subscribe, kokoroStatus.get);
  useAmbience(s.scene?.ambience, settings.ambience, settings.ambienceVolume);
  const sceneMap = s.scene?.map;
  const map = useMemo(
    () => (sceneMap ? generateMap(sceneMap.kind, sceneMap.seed, sceneMap.plan) : null),
    [sceneMap],
  );
  const theme = useTheme(map, s.scene, s.name);
  const fire = useMemo(() => campfireOf(map), [map]);
  const turn = currentTurn(s);
  const waiting = waitingOn(s, snap.thinking);
  const lastNarration = [...events].reverse().find((e) => e.type === "narration");
  const recent = events
    .slice(-12)
    .filter((e): e is Extract<GameEvent, { type: "player.said" }> => e.type === "player.said")
    .slice(-1)[0];
  const party = Object.values(s.party);
  const foes = Object.values(s.monsters);

  const insets = useTvInsets();
  const portraitOf = (id: string) => {
    const h = roster.find((x) => x.id === id);
    if (h) return portraitUrl(heroModel(h.classId));
    const m = s.monsters[id];
    return portraitUrl(foeModel(m?.monsterId ?? m?.name.toLowerCase() ?? "").model);
  };
  const turnChip = snap.thinking
    ? "The Dungeon Master considers…"
    : waiting.kind === "roll"
      ? `${waiting.heroIds.map(nameOf).join(" and ")} to roll`
      : waiting.kind === "turn"
        ? `${nameOf(waiting.heroIds[0]!)}'s turn`
        : waiting.kind === "vote"
          ? `${nameOf(s.departure!.by)} wants to ${whereTo(s)}`
          : waiting.kind === "react"
            ? `Will ${waiting.heroIds.map(nameOf).join(" or ")} step in?`
            : waiting.kind === "anyone"
              ? "What do you do?"
              : "";

  // Told to one player only: the screen says that it happened, not what it was
  const [hush, setHush] = useState<string | null>(null);
  const lastWhisper = [...events].reverse().find((e) => e.type === "whisper");
  const heard = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const id = lastWhisper?.id ?? null;
    if (heard.current === undefined && !events.length) return;
    const fresh = heard.current !== undefined && id !== heard.current;
    heard.current = id;
    if (!fresh || lastWhisper?.type !== "whisper") return;
    setHush(nameOf(lastWhisper.characterId));
    const t = setTimeout(() => setHush(null), 5000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastWhisper?.id, events.length > 0]);
  const asked = Object.values(s.pendingChecks)[0];

  // The code on screen is no use while phones can't get through: say so
  const hostTrouble = !snap.connected && snap.error && (
    <div className="tv-host-trouble" role="alert">
      {snap.error}
    </div>
  );

  if (s.gathering)
    return (
      <div
        className="tv tv3d tv-gather"
        style={{ "--accent": theme.accent } as React.CSSProperties}
      >
        {hostTrouble}
        <div className="tv3d-stage">
          {map && (
            <Board
              map={map}
              state={s}
              heroes={roster}
              movable={[]}
              stepsFor={() => 0}
              onMove={() => {}}
              fit
              look={fire}
              mood="camp"
              insets={{
                top: window.innerHeight * 0.05,
                right: 0,
                bottom: window.innerHeight * 0.18,
                left: window.innerWidth * 0.4,
              }}
            />
          )}
        </div>
        <div className="tv-gather-shade" aria-hidden="true" />
        <section className="tv-gather-title">
          <span className="small-caps">Tonight's tale</span>
          <h1 className="display gilt">{meta.name}</h1>
          {s.premise && <p className="flavour on-dark">{s.premise}</p>}
          {joinUrl && (
            <div className="tv-gather-join">
              <QrCode text={joinUrl} size={168} label="Scan to join this table" />
              <div>
                <div className="small-caps">Scan with your phone, or enter</div>
                <div className="display tv-code">{meta.code}</div>
                <div className="tv-url">
                  {joinUrl.replace(/^https?:\/\//, "").replace(/#.*$/, "")}
                </div>
              </div>
            </div>
          )}
        </section>
        <footer className="tv-gather-seats">
          {party.length ? (
            <Seats s={s} heroes={roster} />
          ) : (
            <p className="flavour on-dark">The fire is lit. Who comes to sit by it?</p>
          )}
          {party.length > 0 && (
            <p className="small-caps">
              {waiting.heroIds.length
                ? `Waiting for ${waiting.heroIds.map(nameOf).join(" and ")}`
                : "Everyone is ready"}
            </p>
          )}
        </footer>
        <a className="btn small ghost tv-gather-leave" href={href({ name: "tables" })}>
          Leave
        </a>
      </div>
    );

  return (
    <div
      className={`tv tv3d${map ? "" : " no-map"}${s.combat ? " fighting" : ""}`}
      style={{ "--accent": theme.accent } as React.CSSProperties}
    >
      <div className="tv3d-stage">
        {map ? (
          <Board
            map={map}
            state={s}
            heroes={roster}
            movable={[]}
            stepsFor={() => 0}
            onMove={() => {}}
            fit
            insets={insets}
            mood={lastNarration?.type === "narration" ? lastNarration.mood : undefined}
          />
        ) : (
          <div className="tv-scene-card">
            <div className="tv-crest" aria-hidden="true">
              ❦
            </div>
            <h2 className="display gilt">{s.scene?.title ?? "The tale begins"}</h2>
            {s.scene?.description && <p className="flavour on-dark">{s.scene.description}</p>}
          </div>
        )}
      </div>
      <div className="tv3d-edge" aria-hidden="true" />
      <Moments state={s} />
      <Captions className="on-stage" />

      <header className="tv3d-title">
        <h1 className="display gilt tv-title">{meta.name}</h1>
        {s.scene && <div className="flavour on-dark tv-scene">{s.scene.title}</div>}
        {Boolean(s.danger) && !s.combat && <DangerPips level={s.danger!} />}
      </header>

      {s.combat && (
        <div className="tv3d-initiative">
          <span className="small-caps">Round {s.combat.round}</span>
          {s.combat.order.map((o, i) => {
            const c = s.party[o.id] ?? s.monsters[o.id];
            const down = c ? c.hp.current <= 0 : false;
            return (
              <motion.img
                key={o.id}
                layout
                src={portraitOf(o.id)}
                alt={nameOf(o.id)}
                title={`${nameOf(o.id)} (${o.initiative})`}
                className={`tv3d-face${s.party[o.id] ? " hero" : " foe"}${i === s.combat!.turn ? " now" : ""}${down ? " down" : ""}`}
              />
            );
          })}
        </div>
      )}

      {hostTrouble}
      <div className="tv3d-tools">
        {turnChip && (
          <span className="tv3d-turn">
            <Icon
              name={snap.thinking ? "quill" : waiting.kind === "roll" ? "d20" : "sword"}
              size={18}
            />
            {turnChip}
          </span>
        )}
        <div className="tv-head-tools">
          {!snap.connected && <span className="tag red">Reconnecting…</span>}
          <button
            className="btn small ghost"
            onClick={() => settingsStore.set((x) => ({ ...x, narrate: !x.narrate }))}
            aria-pressed={settings.narrate}
          >
            {!settings.narrate
              ? "Voice off"
              : voice.state === "loading"
                ? `Voice ${voice.progress}%`
                : voice.state === "failed"
                  ? "No voice"
                  : "Voice on"}
          </button>
          <button
            className="btn small ghost"
            onClick={() => settingsStore.set((x) => ({ ...x, ambience: !x.ambience }))}
            aria-pressed={settings.ambience}
          >
            {settings.ambience ? "Ambience on" : "Ambience off"}
          </button>
          <button
            className="btn small ghost"
            onClick={() =>
              settingsStore.set((x) => {
                const all = Object.keys(SPEEDS) as GameSpeed[];
                return { ...x, gameSpeed: all[(all.indexOf(x.gameSpeed) + 1) % all.length]! };
              })
            }
          >
            {SPEEDS[settings.gameSpeed].label} speed
          </button>
          <button
            className="btn small ghost"
            onClick={() =>
              document.fullscreenElement
                ? void document.exitFullscreen()
                : void document.documentElement.requestFullscreen?.().catch(() => {})
            }
          >
            Full screen
          </button>
          <a className="btn small ghost" href={href({ name: "tables" })}>
            Leave
          </a>
        </div>
      </div>

      <AnimatePresence>
        {asked && !spotlight && (
          <motion.div
            className="tv3d-ask"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <span className="display">
              {nameOf(asked.characterId)}: {asked.label}
              {asked.dc ? `, ${asked.dc} or more` : ""}
            </span>
            <span className="flavour">
              {asked.helpedBy?.length
                ? `${asked.helpedBy.map(nameOf).join(" and ")} is helping. `
                : ""}
              {asked.stakes ? `${asked.stakes}.` : ""}
            </span>
          </motion.div>
        )}
        {hush && (
          <motion.div
            className="tv3d-hush flavour"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            The Dungeon Master leans over and whispers something to {hush}.
          </motion.div>
        )}
      </AnimatePresence>

      <aside className="tv3d-side">
        {party.map((c) => {
          const h = roster.find((x) => x.id === c.id);
          const up = waiting.heroIds.includes(c.id) && waiting.kind !== "anyone";
          const pct = Math.max(0, Math.min(1, c.hp.current / Math.max(1, c.hp.max)));
          return (
            <div
              key={c.id}
              className={`tv3d-card${up || turn?.id === c.id ? " turn" : ""}${c.hp.current <= 0 ? " down" : ""}`}
            >
              <img className="tv3d-card-face" src={portraitOf(c.id)} alt="" />
              <div className="tv3d-card-body">
                <div className="display tv3d-card-name">{c.name}</div>
                {h && (
                  <div className="tv3d-card-sub">
                    {ruleset.races[h.raceId]?.name ?? ""} {ruleset.classes[h.classId]?.name ?? ""} ·{" "}
                    {c.level ?? h.level}
                  </div>
                )}
                <div className="tv3d-hp">
                  <motion.i
                    animate={{ width: `${pct * 100}%` }}
                    className={pct <= 0.35 ? "low" : ""}
                  />
                </div>
                <div className="tv3d-card-foot">
                  <span>
                    {c.hp.current} / {c.hp.max} HP{c.hp.temp ? ` +${c.hp.temp}` : ""}
                  </span>
                  {c.conditions.map((x) => (
                    <span key={x} className="tv3d-cond">
                      {x}
                    </span>
                  ))}
                  <span className="tv3d-ac">
                    <Icon name="shield" size={14} /> {c.ac}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
        {foes.filter((m) => m.hp.current > 0).length > 0 && (
          <div className="tv3d-foes">
            {foes
              .filter((m) => m.hp.current > 0)
              .map((m) => {
                const pct = Math.max(0, Math.min(1, m.hp.current / Math.max(1, m.hp.max)));
                return (
                  <div key={m.id} className={`tv3d-foe${turn?.id === m.id ? " turn" : ""}`}>
                    <img src={portraitOf(m.id)} alt="" />
                    <span className="display">{m.name}</span>
                    <span className="tv3d-hp foe">
                      <motion.i animate={{ width: `${pct * 100}%` }} />
                    </span>
                  </div>
                );
              })}
          </div>
        )}
      </aside>

      <footer className="tv3d-narration">
        <div className="small-caps tv3d-narration-who">
          {lastNarration?.type === "narration" && lastNarration.speaker !== "Narrator"
            ? lastNarration.speaker
            : "The Dungeon Master"}
        </div>
        {recent && (
          <div className="tv-said">
            <span className="small-caps">{nameOf(recent.characterId)}:</span>{" "}
            <Handwriting key={recent.id} text={recent.text} animate />
          </div>
        )}
        {lastNarration?.type === "narration" ? (
          <div className="tv-narration" key={lastNarration.id}>
            <InkReveal text={lastNarration.text} className="flavour" />
          </div>
        ) : (
          <div className="tv-narration flavour">The candles are lit. Join on your phones.</div>
        )}
      </footer>

      {joinUrl && (
        <div className="tv3d-join">
          <QrCode text={joinUrl} size={112} label="Scan to join this table" />
          <div>
            <div className="small-caps">Join on your phone</div>
            <div className="display tv-code">{meta.code}</div>
            <div className="tv-url">{joinUrl.replace(/^https?:\/\//, "").replace(/#.*$/, "")}</div>
          </div>
        </div>
      )}

      <AnimatePresence>
        {spotlight && (
          <motion.div
            className="tv-spotlight"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.04 }}
            transition={{ duration: 0.35 }}
          >
            <div className="small-caps">
              {nameOf(spotlight.actor)} · {spotlight.label}
            </div>
            <RollFaces e={spotlight} size={60} />
            <SpotlightTotal e={spotlight} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SpotlightTotal({ e }: { e: RollEvent }) {
  const d = describeRoll(e);
  const ok = e.result.kind === "d20" ? e.result.success : undefined;
  return (
    <div className="tv-spotlight-total">
      <span className="display">{d.total}</span>
      {ok !== undefined && (
        <span className={`tag ${ok ? "" : "red"}`}>{ok ? "Success" : "Failure"}</span>
      )}
      {d.verdict && <div className="flavour">{d.verdict}</div>}
    </div>
  );
}
