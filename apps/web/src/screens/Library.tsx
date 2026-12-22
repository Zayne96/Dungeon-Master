import { SpeedPicker } from "../components/SpeedPicker";
import { useRef, useState, useSyncExternalStore } from "react";
import { KOKORO_VOICES, kokoroStatus, loadKokoro } from "../state/kokoro";
import { parsePack, type PackIssue } from "@dnd/content";
import { Frame, Divider } from "../components/Frame";
import { packStore, claudeKeyStore, settingsStore, useRuleset } from "../state/stores";
import { browserNarrator, speakingOptions, useVoices } from "../state/voice";
import { useGameServer } from "../state/tables";
import { isBookFile, readBookFile } from "../state/book-file";

export function Library() {
  const packs = packStore.use();
  const settings = settingsStore.use();
  const claude = claudeKeyStore.use();
  const voices = useVoices();
  const server = useGameServer();
  const kokoro = useSyncExternalStore(kokoroStatus.subscribe, kokoroStatus.get, kokoroStatus.get);
  const { packs: active, issues, ruleset } = useRuleset();
  const [importIssues, setImportIssues] = useState<PackIssue[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const oneBook = files.length === 1 && isBookFile(files[0]!.name);
    const allIssues: PackIssue[] = [];
    let added = 0;
    for (const f of Array.from(files)) {
      try {
        let raw: unknown;
        if (isBookFile(f.name)) {
          setMessage(`Reading ${f.name}…`);
          const book = await readBookFile(f, setMessage);
          raw = book.pack;
          setMessage(
            `${book.title}: ${book.chapters} chapters, ${book.scenes} scenes, each with its own map.`,
          );
        } else raw = JSON.parse(await f.text());
        const r = parsePack(raw);
        allIssues.push(...r.issues);
        if (r.ok) {
          packStore.set((all) => [...all.filter((p) => p.id !== r.pack.id), r.pack]);
          added++;
        }
      } catch (e) {
        allIssues.push({
          pack: f.name,
          severity: "error",
          message: isBookFile(f.name)
            ? (e as Error).message
            : `Not valid JSON: ${(e as Error).message}`,
        });
      }
    }
    setImportIssues(allIssues);
    setMessage((m) =>
      added
        ? oneBook
          ? `${m ?? ""} Find it under Play, "Or play an adventure book".`.trim()
          : `${added} pack${added > 1 ? "s" : ""} bound into the library.`
        : "Nothing was imported.",
    );
    if (fileRef.current) fileRef.current.value = "";
  };

  const counts = {
    races: Object.keys(ruleset.races).length,
    classes: Object.keys(ruleset.classes).length,
    backgrounds: Object.keys(ruleset.backgrounds).length,
    items: Object.keys(ruleset.items).length,
  };

  return (
    <div style={{ display: "grid", gap: "1.5rem" }}>
      <Frame>
        <h1 className="display" style={{ color: "var(--blood)" }}>
          The Library
        </h1>
        <p className="flavour">
          Content packs add races, classes, backgrounds and gear. Bind your own homebrew, or
          material from books you own, into this copy of the tome. Packs stay on this device.
        </p>
        <p style={{ fontSize: "0.9rem" }}>
          Loaded: {counts.races} races, {counts.classes} classes, {counts.backgrounds} backgrounds,{" "}
          {counts.items} items.
        </p>
        <Divider />
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "0.6rem" }}>
          {active.map((p) => {
            const imported = packs.some((x) => x.id === p.id);
            return (
              <li
                key={p.id}
                className="choice-card"
                style={{
                  cursor: "default",
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                  alignItems: "center",
                }}
              >
                <div>
                  <h3>
                    {p.name}{" "}
                    <span className="muted" style={{ fontSize: "0.75em" }}>
                      v{p.version}
                    </span>
                  </h3>
                  <div className="tagline">
                    <span className="tag">{p.id}</span>
                    {p.license && <span className="tag">{p.license}</span>}
                    <span className={`tag ${imported ? "red" : ""}`}>
                      {imported ? "Imported" : "Built in"}
                    </span>
                  </div>
                </div>
                {imported && (
                  <button
                    className="btn small ghost on-parchment"
                    onClick={() => packStore.set((all) => all.filter((x) => x.id !== p.id))}
                  >
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <div
          style={{
            marginTop: "1rem",
            display: "flex",
            gap: 8,
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json,.pdf,.md,.markdown,.txt,application/pdf,text/markdown,text/plain"
            multiple
            onChange={(e) => importFiles(e.target.files)}
            className="sr-only"
            id="pack-file"
          />
          <label htmlFor="pack-file" className="btn" style={{ cursor: "pointer" }}>
            Import a campaign or pack
          </label>
          <a
            className="btn ghost on-parchment"
            style={{ textDecoration: "none" }}
            href="https://github.com/zayne96/dungeon-master/blob/main/docs/CONTENT_PACKS.md"
            target="_blank"
            rel="noreferrer"
          >
            Pack format
          </a>
          {message && <span className="flavour">{message}</span>}
        </div>
        {[...importIssues, ...issues.filter((i) => i.severity === "error")].map((i, n) => (
          <p
            key={n}
            style={{
              color: i.severity === "error" ? "var(--blood)" : "var(--ink-soft)",
              fontSize: "0.85rem",
              margin: "0.3rem 0",
            }}
          >
            {i.severity === "error" ? "✗" : "•"} [{i.pack}] {i.message}
          </p>
        ))}
        {issues.filter((i) => i.severity === "warning").length > 0 && (
          <details style={{ marginTop: "0.6rem" }}>
            <summary className="small-caps" style={{ cursor: "pointer" }}>
              Overrides and notes ({issues.filter((i) => i.severity === "warning").length})
            </summary>
            {issues
              .filter((i) => i.severity === "warning")
              .map((i, n) => (
                <p key={n} style={{ fontSize: "0.85rem", margin: "0.2rem 0" }}>
                  • [{i.pack}] {i.message}
                </p>
              ))}
          </details>
        )}
      </Frame>

      <Frame>
        <h2 className="display" style={{ color: "var(--ink)" }}>
          Comfort
        </h2>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={settings.reducedMotion}
            onChange={(e) => settingsStore.set({ ...settings, reducedMotion: e.target.checked })}
          />
          Reduce motion (no page turns, ink bleeds or tumbling dice)
        </label>
        <SpeedPicker />
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={settings.boardSounds}
            onChange={(e) => settingsStore.set({ ...settings, boardSounds: e.target.checked })}
          />{" "}
          Sounds of the pieces on the board
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: "0.6rem" }}>
          <input
            type="checkbox"
            checked={settings.dice3d}
            onChange={(e) => settingsStore.set({ ...settings, dice3d: e.target.checked })}
          />
          Throw 3D dice (physically simulated; turns off with reduced motion)
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: "0.6rem" }}>
          Text size
          <input
            type="range"
            min={0.85}
            max={1.4}
            step={0.05}
            value={settings.textScale}
            onChange={(e) => settingsStore.set({ ...settings, textScale: Number(e.target.value) })}
          />
          <span>{Math.round(settings.textScale * 100)}%</span>
        </label>
      </Frame>

      <Frame>
        <h2 className="display" style={{ color: "var(--ink)" }}>
          The Dungeon Master
        </h2>
        <p style={{ margin: 0 }}>
          Without a key, a scripted DM runs the adventure: it knows the rules and the book, and
          offers things to do, but it can&apos;t improvise. With your own Claude API key, tables on
          this computer are run by Claude, who answers whatever you try. Anthropic bills you for
          each reply.
        </p>
        <div className="field">
          <label htmlFor="claude-key">Claude API key</label>
          <input
            id="claude-key"
            className="ink-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={claude.key}
            onChange={(e) => claudeKeyStore.set({ key: e.target.value.trim() })}
          />
        </div>
        <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
          {claude.key ? "Claude runs the next table you open. " : ""}The key is kept in this browser
          only. Use one with a spending limit, and don&apos;t enter it on a shared computer.
        </p>
      </Frame>

      <Frame>
        <h2 className="display" style={{ color: "var(--ink)" }}>
          Voice and table
        </h2>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={settings.narrate}
            onChange={(e) => settingsStore.set({ ...settings, narrate: e.target.checked })}
          />
          Read the Dungeon Master&apos;s words aloud
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={settings.captions}
            onChange={(e) => settingsStore.set({ ...settings, captions: e.target.checked })}
          />
          Show captions while the narrator speaks
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={settings.ambience}
            onChange={(e) => settingsStore.set({ ...settings, ambience: e.target.checked })}
          />
          Play scene ambience (rain, dripping caves, battle drums) on the TV
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          Ambience volume
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.ambienceVolume}
            onChange={(e) =>
              settingsStore.set({ ...settings, ambienceVolume: Number(e.target.value) })
            }
          />
        </label>
        <div className="field" style={{ marginTop: "0.6rem" }}>
          <label htmlFor="story-voice">
            Storyteller voice (Kokoro, the natural voice from Lux Reader)
          </label>
          <select
            id="story-voice"
            className="ink-select"
            value={settings.storyVoice}
            onChange={(e) => settingsStore.set({ ...settings, storyVoice: e.target.value })}
          >
            {Object.entries(KOKORO_VOICES).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={settings.serverVoice}
            onChange={(e) => settingsStore.set({ ...settings, serverVoice: e.target.checked })}
          />
          Let the game server speak
          {server.tts ? ` (${server.tts} is ready)` : " (when one is running)"}
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={settings.naturalVoice}
            onChange={(e) => {
              settingsStore.set({ ...settings, naturalVoice: e.target.checked });
              if (e.target.checked) void loadKokoro().catch(() => {});
            }}
          />
          Run the storyteller voice on this computer when there is no server (downloads once, 90 to
          330 MB)
        </label>
        {settings.naturalVoice && (
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            {kokoro.state === "loading"
              ? `Preparing the voice… ${kokoro.progress}%`
              : kokoro.state === "ready"
                ? "The storyteller voice is ready on this device."
                : kokoro.state === "failed"
                  ? `The voice could not load here (${kokoro.error}). The words stay on screen.`
                  : "The voice loads the first time it is needed."}
          </p>
        )}
        <button
          className="btn small ghost on-parchment"
          style={{ marginTop: 6, justifySelf: "start" }}
          onClick={() =>
            void (settings.naturalVoice && !server.tts ? loadKokoro() : Promise.resolve())
              .catch(() => {})
              .then(() =>
                browserNarrator.speak(
                  "The torch gutters. Somewhere below, the water begins to sing.",
                  {
                    ...speakingOptions(server.tts ? (server.url ?? undefined) : undefined),
                    mood: "eerie",
                  },
                ),
              )
          }
        >
          Hear a sample
        </button>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={settings.builtInVoice}
            onChange={(e) => settingsStore.set({ ...settings, builtInVoice: e.target.checked })}
          />
          Use this device&apos;s own voice when the storyteller can&apos;t speak (it sounds robotic)
        </label>
        {settings.builtInVoice && voices.length > 0 && (
          <div className="field" style={{ marginTop: "0.6rem" }}>
            <label htmlFor="voice">This device&apos;s own voice</label>
            <select
              id="voice"
              className="ink-select"
              value={settings.voice}
              onChange={(e) => settingsStore.set({ ...settings, voice: e.target.value })}
            >
              <option value="">Best available</option>
              {voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field" style={{ marginTop: "0.6rem" }}>
          <label htmlFor="server">Game server address</label>
          <input
            id="server"
            className="ink-input"
            placeholder="http://192.168.1.20:8787"
            value={settings.serverUrl}
            onChange={(e) => settingsStore.set({ ...settings, serverUrl: e.target.value.trim() })}
          />
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            Leave empty when the server hosts this page. The server runs the AI Dungeon Master and
            lets the TV and every phone share one table.
          </p>
        </div>
      </Frame>

      <Frame>
        <h2 className="display" style={{ color: "var(--ink)" }}>
          Credits & Licences
        </h2>
        {active
          .filter((p) => p.attribution)
          .map((p) => (
            <div key={p.id}>
              <h3 style={{ fontSize: "0.95rem", color: "var(--ink)" }}>{p.name}</h3>
              <p style={{ fontSize: "0.85rem" }}>{p.attribution}</p>
            </div>
          ))}
        <p style={{ fontSize: "0.85rem" }}>
          Interface art, tokens, sigils and dice are drawn for this project. Fonts: Cormorant SC, EB
          Garamond and IM Fell English, under the SIL Open Font License; Homemade Apple, under the
          Apache License 2.0.
        </p>
      </Frame>
    </div>
  );
}
