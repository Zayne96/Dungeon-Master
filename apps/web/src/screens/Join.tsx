/**
 * Joining a table from a phone: scan the TV's code (or type the room code),
 * choose your heroes, take a seat. A device that already has a seat goes
 * straight back to it, which is also where turn reminders land.
 */
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Frame, Divider } from "../components/Frame";
import { HeroPicker, isPlayable } from "../components/HeroPicker";
import { ReadyHeroes } from "../components/ReadyHeroes";
import { characterStore, newId, useRuleset } from "../state/stores";
import { takeReadyHero } from "@dnd/content";
import { href, navigate } from "../state/router";
import type { Character } from "@dnd/rules-engine";
import { saveCharacter } from "../state/stores";
import {
  shareCloset,
  joinTable,
  lookupCode,
  seatFor,
  useGameServer,
  type RemoteTableInfo,
} from "../state/tables";
import { PEER, TROUBLE } from "../state/p2p";

/** `hero` was just made for this table: they sit down as soon as it is found. */
export function Join({ code: initial, hero }: { code: string; hero?: string | undefined }) {
  const server = useGameServer();
  const heroes = characterStore.use();
  const { ruleset } = useRuleset();
  const [code, setCode] = useState(initial.toUpperCase());
  const [info, setInfo] = useState<RemoteTableInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  /** One of the six heroes that come with the game. */
  const [ready, setReady] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Where the table lives: the game server, or a host device (PEER). */
  const [via, setVia] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  /** What is in the way so far, while the search goes on. */
  const [hitch, setHitch] = useState<string | null>(null);
  /** Counts "Try again". */
  const [tries, setTries] = useState(0);
  /** What went wrong taking a seat; shown next to that button. */
  const [seatError, setSeatError] = useState<string | null>(null);
  /** Heroes in the host's closet that this phone does not have yet. */
  const [closet, setCloset] = useState<Character[]>([]);

  useEffect(() => {
    setInfo(null);
    setError(null);
    setHitch(null);
    setVia(null);
    if (!server.checked || code.length !== 4) return;
    let live = true;
    setLooking(true);
    (async () => {
      // The game server first, when there is one; then a host device with that code.
      let why = "No table with that code. Is the game still open on the TV?";
      for (const where of [server.url, PEER].filter((x): x is string => Boolean(x))) {
        try {
          const i = await lookupCode(where, code, (t) => live && setHitch(TROUBLE[t]));
          if (!live) return;
          const seat = seatFor(where, i.id);
          // Already seated here: straight back to the table.
          if (seat && !hero) return navigate({ name: "table", id: seat.id });
          setVia(where);
          setInfo(i);
          if (where === PEER) {
            // Put this phone's heroes in the host's closet, and see everyone else's.
            const mine = characterStore.get().filter((h) => isPlayable(h, ruleset));
            const all = await shareCloset(i, mine).catch(() => i.closet ?? []);
            if (live) setCloset(all);
          }
          return;
        } catch (e) {
          // Not there: try the next. The host device knows best what is wrong.
          if (where === PEER) why = (e as Error).message;
        }
      }
      if (live) setError(why);
    })().finally(() => live && setLooking(false));
    return () => {
      live = false;
    };
  }, [server.checked, server.url, code, tries]);

  const extra = closet.filter((c) => !heroes.some((h) => h.id === c.id));
  const everyone = [...heroes, ...extra];
  const playable = everyone.filter((h) => isPlayable(h, ruleset));
  const seated = info?.heroes.map((h) => h.id) ?? [];

  async function sit(ids = chosen) {
    if (!via || !info) return;
    setBusy(true);
    setSeatError(null);
    try {
      // Heroes picked from the closet come to this phone too, for their sheets.
      for (const h of extra) if (ids.includes(h.id)) saveCharacter(h);
      const mine = playable.filter((h) => ids.includes(h.id));
      const fresh = ready && !hero ? takeReadyHero(ready, newId()) : null;
      if (fresh) saveCharacter(fresh);
      const meta = await joinTable(via, info, fresh ? [...mine, fresh] : mine);
      navigate({ name: "table", id: meta.id });
    } catch (e) {
      setSeatError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Fresh from the creator: no need to pick the hero you just made
  const sat = useRef(false);
  useEffect(() => {
    if (!hero || !info || !via || sat.current || !heroes.some((h) => h.id === hero)) return;
    sat.current = true;
    void sit([hero]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hero, info, via, heroes]);

  return (
    <Frame>
      <h2 className="display" style={{ textAlign: "center" }}>
        Join a table
      </h2>
      <Divider />
      {!server.checked ? (
        <p className="flavour" style={{ textAlign: "center" }}>
          Looking for the table…
        </p>
      ) : (
        <div style={{ display: "grid", gap: "1.2rem" }}>
          <div className="field" style={{ maxWidth: 260, margin: "0 auto", textAlign: "center" }}>
            <label htmlFor="room-code">Room code</label>
            <input
              id="room-code"
              className="ink-input room-code-input"
              value={code}
              maxLength={4}
              autoComplete="off"
              autoCapitalize="characters"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
            />
          </div>
          {looking && (
            <p className="flavour" style={{ textAlign: "center", margin: 0 }}>
              Finding the table…
            </p>
          )}
          {looking && hitch && !error && (
            <p className="flavour" style={{ textAlign: "center", margin: 0 }}>
              {hitch} Still trying…
            </p>
          )}
          {error && (
            <div className="join-trouble" role="alert">
              <p>{error}</p>
              <button className="btn primary" onClick={() => setTries((n) => n + 1)}>
                Try again
              </button>
            </div>
          )}
          {info && (
            <>
              <h3 className="display" style={{ textAlign: "center", margin: 0 }}>
                {info.name}
              </h3>
              {info.heroes.length > 0 && (
                <p className="flavour" style={{ textAlign: "center", margin: 0 }}>
                  At the table: {info.heroes.map((h) => h.name).join(", ")}
                </p>
              )}
              <div>
                <div className="small-caps muted" style={{ marginBottom: 6 }}>
                  Pick a hero and play
                </div>
                <ReadyHeroes
                  ruleset={ruleset}
                  chosen={ready}
                  onPick={(id) => {
                    setReady(ready === id ? null : id);
                    setChosen([]);
                  }}
                />
              </div>
              {playable.length > 0 && (
                <div>
                  <div className="small-caps muted" style={{ marginBottom: 6 }}>
                    Or one from the character closet
                  </div>
                  <HeroPicker
                    heroes={everyone}
                    ruleset={ruleset}
                    chosen={chosen}
                    onChange={(ids) => {
                      setChosen(ids);
                      setReady(null);
                    }}
                    seated={seated}
                  />
                </div>
              )}
              <p className="flavour" style={{ textAlign: "center", margin: 0 }}>
                Rather be somebody new?{" "}
                <a href={href({ name: "create", join: code })}>Make your own hero</a>, and come
                straight back here.
              </p>
              <div className="join-sit">
                {seatError && (
                  <div className="join-trouble" role="alert">
                    <p>{seatError}</p>
                  </div>
                )}
                <motion.button
                  className="btn primary"
                  disabled={busy || (chosen.length === 0 && !ready)}
                  onClick={() => void sit()}
                  whileTap={{ scale: 0.97 }}
                >
                  {busy ? "Pulling up a chair…" : "Take a seat"}
                </motion.button>
                <a
                  className="btn ghost on-parchment"
                  href={href({ name: "tv", id: info.code })}
                  style={{ textDecoration: "none" }}
                >
                  Use this screen as the TV
                </a>
              </div>
            </>
          )}
        </div>
      )}
    </Frame>
  );
}
