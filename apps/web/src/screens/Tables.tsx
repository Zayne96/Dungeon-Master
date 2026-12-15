import { useState } from "react";
import { motion } from "motion/react";
import { deriveSheet } from "@dnd/rules-engine";
import { Frame, Divider } from "../components/Frame";
import { HeroPicker } from "../components/HeroPicker";
import { characterStore, packStore, useRuleset } from "../state/stores";
import { href, navigate } from "../state/router";
import { createTable, deleteTable, tableStore, useGameServer } from "../state/tables";

const PREMISES = [
  {
    title: "The Singing Below the Mill",
    text: "A miller's daughter vanished into the flooded cellars beneath the Tallow Mill, following a song with no words. The rain has not stopped since.",
  },
  {
    title: "The Lantern Road",
    text: "Every lantern on the old trade road went dark on the same night. The caravans that set out since have not arrived, and the waystation keeper is hiding something.",
  },
  {
    title: "A Crown of Moths",
    text: "The young lord of Hollowmere wakes each morning with a new moth-wing pattern on his skin. His physician says it is a curse; his sister says it is a map.",
  },
];

export function Tables() {
  const tables = tableStore.use();
  const heroes = characterStore.use();
  const packs = packStore.use();
  const { ruleset } = useRuleset();
  const server = useGameServer();
  const [name, setName] = useState(PREMISES[0]!.title);
  const [premise, setPremise] = useState(PREMISES[0]!.text);
  const playable = heroes.filter((h) => {
    try {
      deriveSheet(h, ruleset);
      return true;
    } catch {
      return false;
    }
  });
  const [chosen, setChosen] = useState<string[]>(() => playable.slice(0, 4).map((h) => h.id));
  const [where, setWhere] = useState<"local" | "server">("local");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [code, setCode] = useState("");

  async function begin() {
    setBusy(true);
    setError(null);
    try {
      const meta = await createTable({
        name: name.trim() || "An untitled adventure",
        premise,
        heroes: playable.filter((h) => chosen.includes(h.id)),
        server: where === "server" ? server.url : null,
        packs,
        rules: ruleset,
      });
      navigate({ name: "table", id: meta.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "2rem" }}>
      {tables.length > 0 && (
        <Frame>
          <h2 className="display" style={{ textAlign: "center" }}>
            Adventures in progress
          </h2>
          <Divider />
          <div className="card-grid">
            {tables.map((t) => (
              <div key={t.id} className="choice-card" style={{ display: "grid", gap: 6 }}>
                <a
                  href={href({ name: "table", id: t.id })}
                  style={{ textDecoration: "none", color: "inherit" }}
                >
                  <h3>{t.name}</h3>
                  <p className="flavour">
                    {t.heroIds.length} {t.heroIds.length === 1 ? "hero" : "heroes"} ·{" "}
                    {t.mode === "remote" ? `Room ${t.code}` : "This device"} · begun{" "}
                    {new Date(t.createdAt).toLocaleDateString()}
                  </p>
                </a>
                <div style={{ display: "flex", gap: 8 }}>
                  <a
                    className="btn small primary"
                    href={href({ name: "table", id: t.id })}
                    style={{ textDecoration: "none" }}
                  >
                    Return to the table
                  </a>
                  <a
                    className="btn small ghost on-parchment"
                    href={href({ name: "tv", id: t.id })}
                    style={{ textDecoration: "none" }}
                    title="Show the shared board on a TV"
                  >
                    TV
                  </a>
                  {confirmDelete === t.id ? (
                    <button
                      className="btn small ghost on-parchment"
                      onClick={() => deleteTable(t.id)}
                    >
                      Really close it?
                    </button>
                  ) : (
                    <button
                      className="btn small ghost on-parchment"
                      onClick={() => setConfirmDelete(t.id)}
                    >
                      Close
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Frame>
      )}

      {server.url && (
        <Frame>
          <h2 className="display" style={{ textAlign: "center" }}>
            Join a table
          </h2>
          <Divider />
          <form
            className="join-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === 4) navigate({ name: "join", code });
            }}
          >
            <input
              className="ink-input room-code-input"
              aria-label="Room code"
              placeholder="CODE"
              value={code}
              maxLength={4}
              autoCapitalize="characters"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
            />
            <button className="btn primary" disabled={code.length !== 4}>
              Join
            </button>
          </form>
          <p className="flavour" style={{ textAlign: "center", marginBottom: 0 }}>
            Someone else is hosting? Enter the room code from their screen, or scan its QR code.
          </p>
        </Frame>
      )}

      <Frame>
        <h2 className="display" style={{ textAlign: "center" }}>
          Begin an adventure
        </h2>
        <Divider />
        {heroes.length === 0 ? (
          <p className="flavour" style={{ textAlign: "center" }}>
            Every tale needs a hero. <a href={href({ name: "create" })}>Forge one first.</a>
          </p>
        ) : (
          <div style={{ display: "grid", gap: "1.2rem" }}>
            <div>
              <div className="small-caps muted" style={{ marginBottom: 6 }}>
                Choose a tale, or write your own
              </div>
              <div className="card-grid">
                {PREMISES.map((p) => (
                  <button
                    key={p.title}
                    className="choice-card"
                    aria-pressed={name === p.title}
                    onClick={() => {
                      setName(p.title);
                      setPremise(p.text);
                    }}
                  >
                    <h3>{p.title}</h3>
                    <p className="flavour">{p.text}</p>
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="t-name">Title</label>
              <input
                id="t-name"
                className="ink-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="t-premise">Premise for the Dungeon Master</label>
              <textarea
                id="t-premise"
                className="ink-textarea"
                rows={3}
                value={premise}
                onChange={(e) => setPremise(e.target.value)}
              />
            </div>
            <div>
              <div className="small-caps muted" style={{ marginBottom: 6 }}>
                Heroes at the table
              </div>
              <HeroPicker heroes={heroes} ruleset={ruleset} chosen={chosen} onChange={setChosen} />
            </div>
            <div>
              <div className="small-caps muted" style={{ marginBottom: 6 }}>
                Who runs the game
              </div>
              <div className="card-grid">
                <button
                  className="choice-card"
                  aria-pressed={where === "local"}
                  onClick={() => setWhere("local")}
                >
                  <h3>This device</h3>
                  <p className="flavour">
                    A scripted Dungeon Master plays a short adventure. Works offline, with no setup.
                  </p>
                </button>
                <button
                  className="choice-card"
                  aria-pressed={where === "server"}
                  disabled={!server.url}
                  onClick={() => setWhere("server")}
                  style={{ opacity: server.url ? 1 : 0.55 }}
                >
                  <h3>Game server</h3>
                  <p className="flavour">
                    {server.url
                      ? `Found at ${server.url}. ${server.dm?.startsWith("claude") ? "Claude is the Dungeon Master." : "The scripted DM is running (add an API key for Claude)."} Phones and the TV join with a room code.`
                      : "Not found. Start it with pnpm serve, or set its address in the Library."}
                  </p>
                </button>
              </div>
            </div>
            {error && <p className="tag red">{error}</p>}
            <div style={{ textAlign: "center" }}>
              <motion.button
                className="btn primary"
                disabled={busy || chosen.length === 0}
                onClick={() => void begin()}
                whileTap={{ scale: 0.97 }}
              >
                {busy ? "Lighting the candles…" : "Take your seats"}
              </motion.button>
            </div>
          </div>
        )}
      </Frame>
    </div>
  );
}
