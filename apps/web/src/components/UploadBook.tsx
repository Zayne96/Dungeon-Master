import { useRef, useState } from "react";
import { parsePack } from "@dnd/content";
import { readBookFile } from "../state/book-file";
import { packStore } from "../state/stores";

interface Job {
  id: string;
  status: "reading" | "outlining" | "done" | "failed";
  progress: number;
  method?: "claude" | "headings";
  book?: { id: string; title: string; chapters: number; scenes: number };
  error?: string;
}

/**
 * Sends a campaign you own (PDF, Markdown or text) to the game server, which
 * reads it into chapters and scenes on that computer. Each scene's map is
 * then built from what the book says is there.
 */
export function UploadBook({
  serverUrl,
  claude,
  onDone,
}: {
  /** The game server to send the book to; without one it is read on this device. */
  serverUrl: string | null;
  /** Whether Claude outlines the book (the server has an API key). */
  claude: boolean;
  onDone: (bookId: string, title: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function readHere(file: File) {
    const book = await readBookFile(file, setStatus);
    const r = parsePack(book.pack);
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join("; "));
    packStore.set((all) => [...all.filter((p) => p.id !== r.pack.id), r.pack]);
    const id = r.pack.campaigns?.[0]?.id ?? "";
    setStatus(
      `${book.title} is ready: ${book.chapters} ${book.chapters === 1 ? "chapter" : "chapters"}, ${book.scenes} ${book.scenes === 1 ? "scene" : "scenes"}, each with its own map.`,
    );
    onDone(id, book.title);
  }

  async function upload(file: File) {
    setBusy(true);
    setFailed(false);
    setStatus(serverUrl ? `Sending ${file.name}…` : `Reading ${file.name}…`);
    try {
      if (!serverUrl) return await readHere(file);
      const res = await fetch(`${serverUrl}/api/books/import`, {
        method: "POST",
        headers: { "x-filename": encodeURIComponent(file.name) },
        body: file,
      });
      let job = (await res.json()) as Job & { error?: string };
      if (!res.ok) throw new Error(job.error ?? `Upload failed (${res.status})`);
      for (;;) {
        if (job.status === "done" && job.book) break;
        if (job.status === "failed") throw new Error(job.error ?? "Could not read that file");
        setStatus(
          job.status === "outlining"
            ? `Claude is reading the book and planning its scenes${job.progress ? ` (${Math.round(job.progress / 1000)}k written)` : ""}…`
            : "Reading the book…",
        );
        await new Promise((r) => setTimeout(r, 1500));
        job = (await (await fetch(`${serverUrl}/api/books/import/${job.id}`)).json()) as Job;
      }
      const b = job.book;
      setStatus(
        `${b.title} is ready: ${b.chapters} ${b.chapters === 1 ? "chapter" : "chapters"}, ${b.scenes} ${b.scenes === 1 ? "scene" : "scenes"}, each with its own map.`,
      );
      onDone(b.id, b.title);
    } catch (err) {
      setFailed(true);
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="upload-book">
      <input
        ref={input}
        type="file"
        accept=".pdf,.md,.markdown,.txt,application/pdf,text/markdown,text/plain"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Reading…" : "Upload a campaign"}
      </button>
      <p className={failed ? "upload-book-note error" : "upload-book-note muted"}>
        {status ??
          (serverUrl
            ? `A PDF, Markdown or text file of an adventure you own. It stays on the server's computer. ${
                claude
                  ? "Claude reads it into chapters and scenes, and plans a map for each place."
                  : "Chapters and scenes come from its headings, and each map from the words of its scene. Add an API key for a richer reading."
              }`
            : "A PDF, Markdown or text file of an adventure you own. It is read on this device and kept here: chapters and scenes come from its headings, and each scene's map from its words.")}
      </p>
    </div>
  );
}
