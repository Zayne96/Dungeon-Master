import { useRef, useState } from "react";
import { parsePack, type PackIssue } from "@dnd/content";
import { Frame, Divider } from "../components/Frame";
import { packStore, settingsStore, useRuleset } from "../state/stores";

export function Library() {
  const packs = packStore.use();
  const settings = settingsStore.use();
  const { packs: active, issues, ruleset } = useRuleset();
  const [importIssues, setImportIssues] = useState<PackIssue[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const allIssues: PackIssue[] = [];
    let added = 0;
    for (const f of Array.from(files)) {
      try {
        const r = parsePack(JSON.parse(await f.text()));
        allIssues.push(...r.issues);
        if (r.ok) {
          packStore.set((all) => [...all.filter((p) => p.id !== r.pack.id), r.pack]);
          added++;
        }
      } catch (e) {
        allIssues.push({
          pack: f.name,
          severity: "error",
          message: `Not valid JSON: ${(e as Error).message}`,
        });
      }
    }
    setImportIssues(allIssues);
    setMessage(
      added
        ? `${added} pack${added > 1 ? "s" : ""} bound into the library.`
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
            accept="application/json,.json"
            multiple
            onChange={(e) => importFiles(e.target.files)}
            className="sr-only"
            id="pack-file"
          />
          <label htmlFor="pack-file" className="btn" style={{ cursor: "pointer" }}>
            Import a pack (.json)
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
          Garamond and IM Fell English, under the SIL Open Font License.
        </p>
      </Frame>
    </div>
  );
}
