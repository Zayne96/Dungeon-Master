/**
 * Campaign upload from the app: a PDF, Markdown or text file comes in, is
 * read on this computer and saved as a book in data/books. Long books take a
 * while to outline, so the upload starts a job that the app polls.
 */
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import type { CampaignBook } from "@dnd/content";
import {
  bookFromHeadings,
  bookFromOutline,
  bookTitle,
  extractText,
  personalPack,
  slugify,
  type Outline,
} from "./import.js";

export const UPLOAD_MAX = 80_000_000;
export const UPLOAD_TYPES = [".pdf", ".md", ".markdown", ".txt"];

/** Writes the outline with Claude; absent when the server has no API key. */
export type Outliner = (text: string, onProgress: (chars: number) => void) => Promise<Outline>;

export interface ImportJob {
  id: string;
  file: string;
  status: "reading" | "outlining" | "done" | "failed";
  /** Characters of outline written so far, while Claude works. */
  progress: number;
  /** How the chapters were found. */
  method?: "claude" | "headings";
  book?: { id: string; title: string; chapters: number; scenes: number };
  error?: string;
}

export class BookImports {
  private jobs = new Map<string, ImportJob>();

  constructor(
    private booksDir: string,
    private outliner?: Outliner,
  ) {}

  get(id: string): ImportJob | undefined {
    return this.jobs.get(id);
  }

  /** Starts reading an uploaded file; the returned job is updated as it goes. */
  start(fileName: string, bytes: Buffer, title?: string): ImportJob {
    const ext = extname(fileName).toLowerCase();
    if (!UPLOAD_TYPES.includes(ext))
      throw new Error("Upload a PDF, Markdown (.md) or text (.txt) file.");
    const job: ImportJob = {
      id: randomUUID(),
      file: basename(fileName).slice(0, 200),
      status: "reading",
      progress: 0,
    };
    this.jobs.set(job.id, job);
    // Old jobs are only kept so the app can read how they ended.
    if (this.jobs.size > 50) this.jobs.delete(this.jobs.keys().next().value!);
    void this.run(job, ext, bytes, title).catch((err: unknown) => {
      job.status = "failed";
      job.error = (err as Error).message;
    });
    return job;
  }

  private async run(job: ImportJob, ext: string, bytes: Buffer, title?: string) {
    const dir = await mkdtemp(join(tmpdir(), "dnd-upload-"));
    let text: string;
    try {
      const file = join(dir, `book${ext}`);
      await writeFile(file, bytes);
      text = await extractText(file);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    if (text.trim().length < 200)
      throw new Error(
        "Found almost no text. If this is a scanned PDF, it needs OCR first (most PDF readers can do this).",
      );
    const fallbackTitle =
      title?.trim() ||
      bookTitle(text) ||
      basename(job.file, extname(job.file)).replace(/[-_]+/g, " ");
    let book: CampaignBook;
    if (this.outliner) {
      job.status = "outlining";
      job.method = "claude";
      const outline = await this.outliner(text, (n) => (job.progress = n));
      if (title?.trim()) outline.title = title.trim();
      book = bookFromOutline(outline, text);
    } else {
      job.method = "headings";
      book = bookFromHeadings(fallbackTitle, text, slugify(fallbackTitle) || "my-adventure");
    }
    await mkdir(this.booksDir, { recursive: true });
    await writeFile(
      join(this.booksDir, `${book.id}.json`),
      JSON.stringify(personalPack(book), null, 2),
    );
    job.book = {
      id: book.id,
      title: book.title,
      chapters: book.chapters.length,
      scenes: book.chapters.reduce((n, c) => n + c.scenes.length, 0),
    };
    job.status = "done";
  }
}
