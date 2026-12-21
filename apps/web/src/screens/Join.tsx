/**
 * Joining a table from a phone: scan the TV's code (or type the room code),
 * choose your heroes, take a seat. A device that already has a seat goes
 * straight back to it, which is also where turn reminders land.
 */
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Frame, Divider } from "../components/Frame";
import { HeroPicker, isPlayable } from "../components/HeroPicker";
import { characterStore, useRuleset } from "../state/stores";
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
import { PEER } from "../state/p2p";

export function Join({ code: initial }: { code: string }) {
  const server = useGameServer();
  const heroes = characterStore.use();
  const { ruleset } = useRuleset();
  const [code, setCode] = useState(initial.toUpperCase());
  const [info, setInfo] = useState<RemoteTableInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  /** Where the table lives: the game server, or a host device (PEER). */
  const [via, setVia] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  /** Heroes in the host's closet that this phone does not have yet. */
  const [closet, setCloset] = useState<Character[]>([]);

  useEffect(() => {
    setInfo(null);
    setError(null);
    setVia(null);
    if (!server.checked || code.length !== 4) return;
    let live = true;
    setLooking(true);
    (async () => {
      // The game server first, when there is one; then a host device with that code.
      for (const where of [server.url, PEER].filter((x): x is string => Boolean(x))) {
        try {
          const i = await lookupCode(where, code);
          if (!live) return;
          const seat = seatFor(where, i.id);
          // Already seated here: straight back to the table.
          if (seat) return navigate({ name: "table", id: seat.id });
          setVia(where);
          setInfo(i);
          if (where === PEER) {
            // Put this phone's heroes in the host's closet, and see everyone else's.
            const mine = characterStore.get().filter((h) => isPlayable(h, ruleset));
            const all = await shareCloset(i, mine).catch(() => i.closet ?? []);
            if (live) setCloset(all);
          }
          return;
        } catch {
          /* not there: try the next */
        }
      }
      if (live) setError("No table with that code. Is the host's page still open on the TV?");
    })().finally(() => live && setLooking(false));
    return () => {
      live = false;
    };
  }, [server.checked, server.url, code]);

  const extra = closet.filter((c) => !heroes.some((h) => h.id === c.id));
  const everyone = [...heroes, ...extra];
  const playable = everyone.filter((h) => isPlayable(h, ruleset));
  const seated = info?.heroes.map((h) => h.id) ?? [];

  async function sit() {
    if (!via || !info) return;
    setBusy(true);
    setError(null);
    try {
      // Heroes picked from the closet come to this phone too, for their sheets.
      for (const h of extra) if (chosen.includes(h.id)) saveCharacter(h);
      const meta = await joinTable(
        via,
        info,
        playable.filter((h) => chosen.includes(h.id)),
      );
      navigate({ name: "table", id: meta.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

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
          {error && (
            <p className="tag red" style={{ justifySelf: "center" }}>
              {error}
            </p>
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
              {playable.length === 0 ? (
                <p className="flavour" style={{ textAlign: "center" }}>
                  There are no heroes in the closet yet.{" "}
                  <a href={href({ name: "create" })}>Forge one</a>, then come back to this page.
                </p>
              ) : (
                <div>
                  <div className="small-caps muted" style={{ marginBottom: 6 }}>
                    Who will you play?
                  </div>
                  <HeroPicker
                    heroes={everyone}
                    ruleset={ruleset}
                    chosen={chosen}
                    onChange={setChosen}
                    seated={seated}
                  />
                </div>
              )}
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <motion.button
                  className="btn primary"
                  disabled={busy || chosen.length === 0}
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
