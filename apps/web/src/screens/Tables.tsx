import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { deriveSheet } from "@dnd/rules-engine";
import { Frame, Divider } from "../components/Frame";
import { HeroPicker } from "../components/HeroPicker";
import { takeReadyHero } from "@dnd/content";
import { ReadyHeroes } from "../components/ReadyHeroes";
import { characterStore, newId, packStore, saveCharacter, useRuleset } from "../state/stores";
import { href, navigate } from "../state/router";
import { createTable, deleteTable, hasClaude, tableStore, useGameServer } from "../state/tables";
import { UploadBook } from "../components/UploadBook";
import { PEER } from "../state/p2p";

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

interface BookCard {
  id: string;
  title: string;
  summary: string;
  levels?: string | undefined;
  credit?: string | undefined;
  license?: string | undefined;
  personal: boolean;
  chapters: number;
}

export function Tables({ board = false }: { board?: boolean }) {
  const tables = tableStore.use();
  const heroes = characterStore.use();
  const packs = packStore.use();
  const { ruleset, campaigns } = useRuleset();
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
  /** One of the heroes that come with the game, to play as well as or instead of your own. */
  const [ready, setReady] = useState<string | null>(null);
  const [where, setWhere] = useState<"local" | "host" | "server">(board ? "host" : "local");
  // Board mode: this screen is the TV / DM screen. Use the game server when there is one.
  useEffect(() => {
    if (board) setWhere(server.url ? "server" : "host");
  }, [board, server.url]);
  // Only Claude can run a premise that has no adventure written for it.
  const improvises = where === "server" ? Boolean(server.dm?.startsWith("claude")) : hasClaude();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [bookId, setBookId] = useState<string | null>(null);
  const [serverBooks, setServerBooks] = useState<BookCard[]>([]);
  const [booksVersion, setBooksVersion] = useState(0);
  useEffect(() => {
    if (where !== "server" || !server.url) return;
    let live = true;
    fetch(`${server.url}/api/books`)
      .then((r) => (r.ok ? (r.json() as Promise<BookCard[]>) : []))
      .then((b) => live && setServerBooks(b))
      .catch(() => live && setServerBooks([]));
    return () => {
      live = false;
    };
  }, [where, server.url, booksVersion]);
  const books = useMemo(() => {
    const here: BookCard[] = Object.values(campaigns).map((b) => ({
      id: b.id,
      title: b.title,
      summary: b.summary,
      levels: b.levels,
      credit: b.credit,
      license: b.license,
      personal: b.personal,
      chapters: b.chapters.length,
    }));
    const extra = where === "server" ? serverBooks.filter((b) => !campaigns[b.id]) : [];
    return [...here, ...extra];
  }, [campaigns, serverBooks, where]);
  const book = books.find((b) => b.id === bookId) ?? null;
  // A book just uploaded: its summary arrives with the refreshed list.
  const [justUploaded, setJustUploaded] = useState<string | null>(null);
  useEffect(() => {
    if (justUploaded && book?.id === justUploaded) {
      setPremise(book.summary);
      setJustUploaded(null);
    }
  }, [justUploaded, book]);

  async function begin() {
    setBusy(true);
    setError(null);
    try {
      const fresh = !board && ready ? takeReadyHero(ready, newId()) : null;
      if (fresh) saveCharacter(fresh);
      const meta = await createTable({
        name: name.trim() || "An untitled adventure",
        premise,
        ...(book ? { bookId: book.id } : {}),
        heroes: board
          ? []
          : [...playable.filter((h) => chosen.includes(h.id)), ...(fresh ? [fresh] : [])],
        server: where === "server" ? server.url : where === "host" ? PEER : null,
        packs,
        rules: ruleset,
      });
      navigate(
        board && meta.mode !== "local"
          ? { name: "tv", id: meta.id }
          : { name: "table", id: meta.id },
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "2rem" }}>
      {!board && (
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
            Playing with friends? Enter the code from the TV, or scan the square next to it.
          </p>
        </Frame>
      )}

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
                    {t.mode === "local" ? "This device" : `Room ${t.code}`} · begun{" "}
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

      <Frame>
        <h2 className="display" style={{ textAlign: "center" }}>
          {board ? "Start the board" : "Or begin one on this device"}
        </h2>
        {board && (
          <p className="flavour" style={{ textAlign: "center" }}>
            This screen becomes the board: map, story and whose turn it is. After you start, players
            join from their phones with the room code shown on it.
          </p>
        )}
        <Divider />
        <div style={{ display: "grid", gap: "1.2rem" }}>
          <div>
            <div className="small-caps muted" style={{ marginBottom: 6 }}>
              Choose a tale, or write your own
            </div>
            <div className="card-grid">
              {PREMISES.map((p, i) => (
                <button
                  key={p.title}
                  className="choice-card"
                  aria-pressed={!book && name === p.title}
                  disabled={i > 0 && !improvises}
                  onClick={() => {
                    setBookId(null);
                    setName(p.title);
                    setPremise(p.text);
                  }}
                >
                  <h3>{p.title}</h3>
                  <p className="flavour">{p.text}</p>
                  {i > 0 && !improvises && (
                    <p className="muted" style={{ margin: 0 }}>
                      Needs Claude as the DM. Add a key in the Library.
                    </p>
                  )}
                </button>
              ))}
            </div>
          </div>
          {
            <div>
              <div className="small-caps muted" style={{ marginBottom: 6 }}>
                Or play an adventure book
              </div>
              <div className="card-grid">
                {books.map((b) => (
                  <button
                    key={b.id}
                    className="choice-card"
                    aria-pressed={bookId === b.id}
                    onClick={() => {
                      setBookId(b.id);
                      setName(b.title);
                      setPremise(b.summary);
                    }}
                  >
                    <h3>{b.title}</h3>
                    <p className="flavour">{b.summary}</p>
                    <p className="muted" style={{ fontSize: "0.8rem", margin: 0 }}>
                      {[
                        `${b.chapters} ${b.chapters === 1 ? "chapter" : "chapters"}`,
                        b.levels ? `levels ${b.levels}` : null,
                        b.personal ? "your own copy" : b.license,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </button>
                ))}
              </div>
              {
                <UploadBook
                  serverUrl={where === "server" ? server.url : null}
                  claude={Boolean(server.dm?.startsWith("claude"))}
                  onDone={(id, title) => {
                    setBooksVersion((v) => v + 1);
                    setBookId(id);
                    setName(title);
                    setJustUploaded(id);
                  }}
                />
              }
              {book?.credit && (
                <p className="muted" style={{ fontSize: "0.8rem", marginTop: 6 }}>
                  {book.credit}
                </p>
              )}
            </div>
          }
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
            <label htmlFor="t-premise">
              {book ? "Notes for the Dungeon Master" : "Premise for the Dungeon Master"}
            </label>
            <textarea
              id="t-premise"
              className="ink-textarea"
              rows={3}
              value={premise}
              onChange={(e) => setPremise(e.target.value)}
            />
          </div>
          {!board && (
            <div>
              <div className="small-caps muted" style={{ marginBottom: 6 }}>
                Heroes at the table
              </div>
              <ReadyHeroes
                ruleset={ruleset}
                chosen={ready}
                onPick={(id) => setReady(ready === id ? null : id)}
              />
              <p className="flavour" style={{ textAlign: "center" }}>
                {heroes.length ? "Or bring your own, or " : "Or "}
                <a href={href({ name: "create" })}>make a new one</a>.
              </p>
              <HeroPicker heroes={heroes} ruleset={ruleset} chosen={chosen} onChange={setChosen} />
            </div>
          )}
          <div>
            <div className="small-caps muted" style={{ marginBottom: 6 }}>
              Who runs the game
            </div>
            <div className="card-grid">
              {!board && (
                <button
                  className="choice-card"
                  aria-pressed={where === "local"}
                  onClick={() => setWhere("local")}
                >
                  <h3>Just this device</h3>
                  <p className="flavour">Everyone plays here. Works offline, with no setup.</p>
                </button>
              )}
              <button
                className="choice-card"
                aria-pressed={where === "host"}
                onClick={() => setWhere("host")}
              >
                <h3>This device, phones join</h3>
                <p className="flavour">
                  This screen hosts the table and shows a room code; phones join with it from
                  anywhere. Keep this page open while you play.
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
              disabled={busy || (board ? where === "local" : chosen.length === 0 && !ready)}
              onClick={() => void begin()}
              whileTap={{ scale: 0.97 }}
            >
              {busy ? "Lighting the candles…" : board ? "Open the board" : "Take your seats"}
            </motion.button>
          </div>
        </div>
      </Frame>
    </div>
  );
}
