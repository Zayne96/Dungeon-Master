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
import {
  joinTable,
  lookupCode,
  seatFor,
  useGameServer,
  type RemoteTableInfo,
} from "../state/tables";

export function Join({ code: initial }: { code: string }) {
  const server = useGameServer();
  const heroes = characterStore.use();
  const { ruleset } = useRuleset();
  const [code, setCode] = useState(initial.toUpperCase());
  const [info, setInfo] = useState<RemoteTableInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setInfo(null);
    setError(null);
    if (!server.url || code.length !== 4) return;
    let live = true;
    lookupCode(server.url, code)
      .then((i) => {
        if (!live) return;
        const seat = seatFor(server.url!, i.id);
        // Already seated here: straight back to the table.
        if (seat) return navigate({ name: "table", id: seat.id });
        setInfo(i);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [server.url, code]);

  const playable = heroes.filter((h) => isPlayable(h, ruleset));
  const seated = info?.heroes.map((h) => h.id) ?? [];

  async function sit() {
    if (!server.url || !info) return;
    setBusy(true);
    setError(null);
    try {
      const meta = await joinTable(
        server.url,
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
          Looking for the game server…
        </p>
      ) : !server.url ? (
        <p className="flavour" style={{ textAlign: "center" }}>
          There is no game server here. Open the address shown on the TV, or set the server's
          address in the <a href={href({ name: "library" })}>Library</a>.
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
                  You have no heroes on this device yet.{" "}
                  <a href={href({ name: "create" })}>Forge one</a>, then come back to this page.
                </p>
              ) : (
                <div>
                  <div className="small-caps muted" style={{ marginBottom: 6 }}>
                    Who will you play?
                  </div>
                  <HeroPicker
                    heroes={heroes}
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
