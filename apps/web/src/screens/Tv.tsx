/**
 * The TV: the shared board everyone looks up at. It shows the map, the
 * party, whose move it is and the Dungeon Master's latest words, reads them
 * aloud, and puts each roll centre stage. Phones join from the code in the
 * corner; nothing here needs touching once it is up.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { generateMap } from "@dnd/mapgen";
import { currentTurn, type GameEvent, type RollEvent } from "@dnd/rules-engine";
import { liveEvents, waitingOn } from "@dnd/dm";
import { Board } from "../components/Board";
import { InkReveal } from "../components/Ink";
import { QrCode } from "../components/QrCode";
import { RollFaces, describeRoll } from "../components/DiceTray";
import { Token } from "../components/Sigil";
import { Handwriting } from "../components/Handwriting";
import { settingsStore, useRuleset } from "../state/stores";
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
import { Captions } from "../components/Captions";
import { useAmbience } from "../state/ambience";
import { browserNarrator } from "../state/voice";
import { HpBar } from "./Table";
import { defaultToken, initialsOf } from "./creator-logic";

/** A saved table on this device, or a room code on the game server. */
function useTvMeta(key: string): { meta?: TableMeta; error?: string } {
  const local = tableStore.use().find((t) => t.id === key);
  const server = useGameServer();
  const [remote, setRemote] = useState<{ meta?: TableMeta; error?: string }>({});
  useEffect(() => {
    if (local || !server.url) return;
    let live = true;
    lookupCode(server.url, key)
      .then((info) => live && setRemote({ meta: spectatorMeta(server.url!, info) }))
      .catch((e: Error) => live && setRemote({ error: e.message }));
    return () => {
      live = false;
    };
  }, [local, server.url, key]);
  if (local) return { meta: local };
  if (server.checked && !server.url) return { error: "No game server found for that room code." };
  return remote;
}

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
  const s = snap.state;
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
  useEffect(() => {
    if (seen.current === null) {
      if (events.length) seen.current = events.length;
      return;
    }
    const fresh = events.slice(seen.current);
    seen.current = events.length;
    for (const e of fresh) {
      if (e.type === "narration" && settings.narrate)
        browserNarrator.speak(e.text, {
          ...(e.mood ? { mood: e.mood } : {}),
          voice: settings.voice,
          server: settings.serverVoice ? meta?.server : undefined,
          storyVoice: settings.storyVoice,
          deviceKokoro: settings.deviceKokoro,
        });
      if (e.type === "roll") setSpotlight(e as RollEvent);
    }
  }, [
    events,
    settings.narrate,
    settings.voice,
    settings.serverVoice,
    settings.storyVoice,
    settings.deviceKokoro,
    meta?.server,
  ]);
  useEffect(() => () => browserNarrator.stop(), []);
  useEffect(() => {
    if (!spotlight) return;
    const t = setTimeout(() => setSpotlight(null), 4200);
    return () => clearTimeout(t);
  }, [spotlight]);

  useAmbience(s.scene?.ambience, settings.ambience, settings.ambienceVolume);
  const sceneMap = s.scene?.map;
  const map = useMemo(
    () => (sceneMap ? generateMap(sceneMap.kind, sceneMap.seed, sceneMap.tags) : null),
    [sceneMap],
  );
  const turn = currentTurn(s);
  const waiting = waitingOn(s, snap.thinking);
  const lastNarration = [...events].reverse().find((e) => e.type === "narration");
  const recent = events
    .filter((e): e is Extract<GameEvent, { type: "player.said" }> => e.type === "player.said")
    .slice(-1)[0];
  const party = Object.values(s.party);
  const foes = Object.values(s.monsters);

  return (
    <div className="tv">
      <header className="tv-head">
        <div>
          <h1 className="display gilt tv-title">{meta.name}</h1>
          {s.scene && <div className="flavour on-dark tv-scene">{s.scene.title}</div>}
        </div>
        <div className="tv-head-tools">
          {!snap.connected && <span className="tag red">Reconnecting…</span>}
          <button
            className="btn small ghost"
            onClick={() => settingsStore.set((x) => ({ ...x, narrate: !x.narrate }))}
            aria-pressed={settings.narrate}
          >
            {settings.narrate ? "🔊 Narrator on" : "🔈 Narrator off"}
          </button>
          <button
            className="btn small ghost"
            onClick={() => settingsStore.set((x) => ({ ...x, ambience: !x.ambience }))}
            aria-pressed={settings.ambience}
          >
            {settings.ambience ? "♫ Ambience on" : "♫ Ambience off"}
          </button>
          <button
            className="btn small ghost"
            onClick={() =>
              document.fullscreenElement
                ? void document.exitFullscreen()
                : void document.documentElement.requestFullscreen?.().catch(() => {})
            }
          >
            ⛶ Full screen
          </button>
          <a className="btn small ghost" href={href({ name: "tables" })}>
            Leave
          </a>
        </div>
      </header>

      <div className="tv-body">
        <section className="tv-stage">
          <Captions className="on-stage" />
          {map ? (
            <Board
              map={map}
              state={s}
              heroes={roster}
              movable={[]}
              stepsFor={() => 0}
              onMove={() => {}}
              fit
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
        </section>

        <aside className="tv-side">
          <div className="tv-party">
            {party.map((c) => {
              const h = roster.find((x) => x.id === c.id);
              const up = waiting.heroIds.includes(c.id) && waiting.kind !== "anyone";
              return (
                <div
                  key={c.id}
                  className={`tv-hero${up ? " up" : ""}${turn?.id === c.id ? " turn" : ""}`}
                >
                  {h ? (
                    <Token
                      style={h.token ?? defaultToken(h.classId)}
                      size={56}
                      initials={initialsOf(h.name)}
                    />
                  ) : (
                    <div className="foe-mark">✦</div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="display tv-hero-name">{c.name}</div>
                    <HpBar c={c} />
                  </div>
                </div>
              );
            })}
          </div>
          {foes.length > 0 && (
            <div className="tv-foes">
              {foes.map((m) => (
                <div key={m.id} className={`tv-hero foe${turn?.id === m.id ? " turn" : ""}`}>
                  <div className="foe-mark" aria-hidden="true">
                    ☠
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="display tv-hero-name">{m.name}</div>
                    <HpBar c={m} />
                  </div>
                </div>
              ))}
            </div>
          )}
          {s.combat && (
            <div className="tv-initiative small-caps">
              Round {s.combat.round} ·{" "}
              {s.combat.order.map((o, i) => (
                <span key={o.id} className={i === s.combat!.turn ? "now" : ""}>
                  {nameOf(o.id)}
                  {i < s.combat!.order.length - 1 ? " → " : ""}
                </span>
              ))}
            </div>
          )}
          {joinUrl && (
            <div className="tv-join">
              <QrCode text={joinUrl} size={132} label="Scan to join this table" />
              <div>
                <div className="small-caps muted">Join on your phone</div>
                <div className="display tv-code">{meta.code}</div>
                <div className="tv-url">{joinUrl.replace(/^https?:\/\//, "")}</div>
              </div>
            </div>
          )}
        </aside>
      </div>

      <footer className="tv-ticker">
        <div className="tv-waiting small-caps">
          {snap.thinking ? (
            <>
              <span className="quill" aria-hidden="true">
                ✒
              </span>{" "}
              The Dungeon Master considers…
            </>
          ) : waiting.kind === "roll" ? (
            `Waiting on ${waiting.heroIds.map(nameOf).join(" and ")}: ${waiting.reason.replace(/^The Dungeon Master calls for /, "")}`
          ) : waiting.kind === "turn" ? (
            `${nameOf(waiting.heroIds[0]!)}'s turn`
          ) : waiting.kind === "anyone" ? (
            "What do you do?"
          ) : (
            ""
          )}
        </div>
        {recent && (
          <div className="tv-said">
            <span className="small-caps">{nameOf(recent.characterId)}:</span>{" "}
            <Handwriting key={recent.id} text={recent.text} animate />
          </div>
        )}
        {lastNarration?.type === "narration" && (
          <div className="tv-narration" key={lastNarration.id}>
            {lastNarration.speaker !== "Narrator" && (
              <span className="small-caps speaker">{lastNarration.speaker} · </span>
            )}
            <InkReveal text={lastNarration.text} className="flavour" />
          </div>
        )}
      </footer>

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
            <RollFaces e={spotlight} size={88} />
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
