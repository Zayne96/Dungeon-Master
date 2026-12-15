import { useMemo, useState } from "react";
import { packStore } from "../state/stores";
import { Viewport } from "./Viewport";
import { generateMap, sceneSeed, visibleFrom, planScene } from "@dnd/mapgen";
import type { CampaignBook } from "@dnd/content";
import { importBook } from "./upload";
export function Upload({ selected }: { selected?: (book: CampaignBook) => void }) {
  const [status, setStatus] = useState("");
  const [loaded, setLoaded] = useState<CampaignBook>();
  const [busy, setBusy] = useState(false);
  async function read(file: File) {
    setLoaded(undefined);
    setBusy(true);
    setStatus("Reading " + file.name + "…");
    try {
      const pack = await importBook(file);
      const book = pack.campaigns[0]!;
      const list = [...packStore.get().filter((p) => p.id !== pack.id), pack];
      localStorage.setItem("dd.packs.v1", JSON.stringify(list));
      packStore.set(list);
      setLoaded(book);
      const n = locations(book).length;
      setStatus(
        book.title +
          " · " +
          (n === 0 ? "Story only" : n === 1 ? "1 map" : n + " maps") +
          " · Saved to Library",
      );
      selected?.(book);
    } catch (e) {
      setStatus(
        e instanceof DOMException
          ? "Browser storage is full or unavailable. Choose a shorter chapter."
          : (e as Error).message.slice(0, 220),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="upload">
      <label className="btn ghost">
        Import campaign
        <input
          hidden
          aria-label="Import campaign"
          disabled={busy}
          type="file"
          accept=".json,.pdf,.md,.txt,.markdown"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void read(f);
          }}
        />
      </label>
      <div>
        <span role="status">{status || "PDF, Markdown, text or campaign JSON"}</span>
        <small>
          Use a heading per location. Files are read on this device. Hosting a server table shares
          imported packs with your host.
        </small>
      </div>
      {loaded && <Survey book={loaded} />}
    </section>
  );
}

function locations(book: CampaignBook) {
  return book.chapters.flatMap((ch, i) => {
    const scenes = ch.scenes.length
      ? ch.scenes
      : [{ title: ch.title, description: ch.text ?? ch.summary, map: undefined }];
    return scenes
      .filter((s) => s.map !== "none")
      .map((s) => ({
        ...planScene(s.title, s.description, s.map),
        title: s.title,
        seed: sceneSeed(book.id, i, s.title),
      }));
  });
}
function Survey({ book }: { book: CampaignBook }) {
  const [index, setIndex] = useState<number>();
  const plans = useMemo(() => locations(book), [book]);
  const plan = index === undefined ? undefined : plans[index];
  const preview = useMemo(() => {
    if (!plan) return;
    const map = generateMap(plan.kind, plan.seed, plan.tags);
    const seen = new Set(visibleFrom(map, map.start[0]!, 11).map((p) => p.x + "," + p.y));
    return { map, pieces: [], visible: seen, explored: seen, cut: false, fit: true };
  }, [plan]);
  if (!plans.length) return null;
  return (
    <>
      <button
        className="btn small"
        aria-expanded={!!plan}
        onClick={() => setIndex(plan ? undefined : 0)}
      >
        {plan ? "Close preview" : "Preview maps"}
      </button>
      {plan && preview && (
        <aside className="survey">
          <label>
            Location
            <select
              className="ink-select"
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            >
              {plans.map((p, i) => (
                <option key={i} value={i}>
                  {i + 1}. {p.title}
                </option>
              ))}
            </select>
          </label>
          <span>{[plan.kind, ...plan.tags].join(" · ")}</span>
          <Viewport world={preview} />
        </aside>
      )}
    </>
  );
}
