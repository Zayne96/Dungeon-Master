/**
 * Adventure books the server can run: the built-in ones, any inside a
 * table's packs, and books imported on this computer (data/books/*.json,
 * written by `pnpm import-adventure`). Imported books stay on this machine.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { campaignBookSchema, parsePack, type CampaignBook } from "@dnd/content";

export interface BookListing {
  id: string;
  title: string;
  summary: string;
  levels?: string;
  tone?: string;
  credit?: string;
  license?: string;
  personal: boolean;
  chapters: number;
  source: "built-in" | "this computer";
}

/** Reads every book in a folder. A file may hold one book or a whole pack. */
export async function loadLocalBooks(dir: string): Promise<CampaignBook[]> {
  let names: string[] = [];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const out: CampaignBook[] = [];
  for (const name of names.sort()) {
    try {
      const raw: unknown = JSON.parse(await readFile(join(dir, name), "utf8"));
      const asBook = campaignBookSchema.safeParse(raw);
      if (asBook.success) {
        out.push(asBook.data);
        continue;
      }
      const asPack = parsePack(raw);
      if (asPack.ok) out.push(...asPack.pack.campaigns);
      else console.warn(`Skipping ${name}: not a book or pack`);
    } catch (err) {
      console.warn(`Skipping ${name}: ${(err as Error).message}`);
    }
  }
  return out;
}

export function listing(book: CampaignBook, source: BookListing["source"]): BookListing {
  return {
    id: book.id,
    title: book.title,
    summary: book.summary,
    ...(book.levels ? { levels: book.levels } : {}),
    ...(book.tone ? { tone: book.tone } : {}),
    ...(book.credit ? { credit: book.credit } : {}),
    ...(book.license ? { license: book.license } : {}),
    personal: book.personal,
    chapters: book.chapters.length,
    source,
  };
}
